"""Used-MacBook price prediction: median baseline vs ridge vs random forest vs XGBoost.

    ml/.venv/bin/python ml/price_experiment.py

Data: data/market/used_listings_bikroy.csv (Bikroy asking prices). Faulty ads and ads
without RAM/storage are left out of training and testing; faulty ads are used afterwards
to test the price warning. Evaluation is leave-one-out: every ad is predicted by a model
trained on all the others. Hyper-parameters are fixed in advance (not tuned on the test
folds), so the reported errors are not optimistic. Outputs go to ml/results/.
"""
from __future__ import annotations

import json
import warnings
import math
import pathlib
import re

import matplotlib
import numpy as np
import pandas as pd
from scipy.stats import wilcoxon
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.model_selection import LeaveOneOut
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBRegressor

matplotlib.use('Agg')
# numpy 2 + Apple Accelerate prints spurious 'matmul' RuntimeWarnings; results are unaffected
warnings.filterwarnings('ignore', category=RuntimeWarning, message='.*matmul.*')
import matplotlib.pyplot as plt  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'ml/results'
OUT.mkdir(parents=True, exist_ok=True)
SEED = 42
NOW = 2026.95  # collection date, 12 Dec 2026

# ---------------------------------------------------------------- features
def features(df: pd.DataFrame, fill: dict | None = None) -> tuple[pd.DataFrame, dict]:
    """Numeric features known at intake time. Missing battery/cycles are filled with the
    training median and flagged; `fill` carries training medians to the test row."""
    gen = df['chip'].str.extract(r'M(\d)')[0].astype(int)
    tier = df['chip'].map(lambda c: 2 if 'Max' in c else 1 if 'Pro' in c else 0)
    notes = df['notes'].fillna('').str.lower()
    X = pd.DataFrame({
        'chip_gen': gen,
        'chip_tier': tier,
        'is_pro_model': (df['model_family'] == 'MacBook Pro').astype(int),
        'display_in': df['display_in'].astype(float),
        'log2_ram': np.log2(df['ram_gb'].astype(float)),
        'log2_storage': np.log2(df['storage_gb'].astype(float)),
        'age_years': NOW - df['year'].astype(float),
        'battery_pct': df['battery_pct'],
        'cycle_count': df['cycle_count'],
        'battery_missing': df['battery_pct'].isna().astype(int),
        'cycles_missing': df['cycle_count'].isna().astype(int),
        'like_new': notes.str.contains(r'like new|brand new|pristine|spotless|mint|showroom|100% fresh').astype(int),
        'wear_mentioned': (notes.str.contains(r'dent|scratch|spot|mark')
                           & ~notes.str.contains(r'no (?:dent|scratch|spot|mark)')).astype(int),
        'with_box': notes.str.contains(r'\bbox\b').astype(int),
        'refurbished': (df['condition'] == 'refurbished').astype(int),
    })
    fill = fill or {'battery_pct': X['battery_pct'].median(), 'cycle_count': X['cycle_count'].median()}
    X['battery_pct'] = X['battery_pct'].fillna(fill['battery_pct'])
    X['cycle_count'] = X['cycle_count'].fillna(fill['cycle_count'])
    return X, fill


# ---------------------------------------------------------------- models
class MedianBaseline:
    """What a seller does by hand: median asking price of the same configuration,
    falling back to the same chip and family, then to everything."""
    name = 'Median of same config'

    def fit(self, df, y):
        self.df = df.assign(y=y)
        return self

    def predict(self, df):
        out = []
        for _, r in df.iterrows():
            for keys in (['model_family', 'chip', 'ram_gb', 'storage_gb'], ['model_family', 'chip'], []):
                m = self.df
                for k in keys:
                    m = m[m[k] == r[k]]
                if len(m):
                    out.append(float(np.median(m['y'])))
                    break
        return np.array(out)


def ridge():
    return make_pipeline(StandardScaler(), Ridge(alpha=1.0))


def forest():
    return RandomForestRegressor(n_estimators=500, min_samples_leaf=2, random_state=SEED, n_jobs=-1)


def xgb():
    return XGBRegressor(n_estimators=400, max_depth=3, learning_rate=0.05, subsample=0.8,
                        colsample_bytree=0.8, min_child_weight=2, random_state=SEED, n_jobs=4)


MODELS = {'Median of same config': None, 'Ridge regression': ridge, 'Random forest': forest, 'XGBoost': xgb}


# ---------------------------------------------------------------- data
raw = pd.read_csv(ROOT / 'data/market/used_listings_bikroy.csv')
usable = raw[raw['ram_gb'].notna() & raw['storage_gb'].notna()].copy()
good = usable[usable['faulty'] == 'no'].reset_index(drop=True)
faulty = usable[usable['faulty'] == 'yes'].reset_index(drop=True)
y_bdt = good['asking_price_bdt'].astype(float).to_numpy()
y_log = np.log(y_bdt)
print(f'{len(raw)} ads, {len(good)} used for training/testing, {len(faulty)} faulty kept aside')

# ---------------------------------------------------------------- leave-one-out
preds = {name: np.zeros(len(good)) for name in MODELS}
for train, test in LeaveOneOut().split(good):
    tr, te = good.iloc[train], good.iloc[test]
    preds['Median of same config'][test] = MedianBaseline().fit(tr, y_bdt[train]).predict(te)
    Xtr, fill = features(tr)
    Xte, _ = features(te, fill)
    for name, make in MODELS.items():
        if make:
            preds[name][test] = np.exp(make().fit(Xtr, y_log[train]).predict(Xte))


def metrics(p):
    err = p - y_bdt
    ape = np.abs(err) / y_bdt
    return {
        'MAE_bdt': float(np.mean(np.abs(err))),
        'RMSE_bdt': float(math.sqrt(np.mean(err ** 2))),
        'MAPE_pct': float(100 * np.mean(ape)),
        'median_APE_pct': float(100 * np.median(ape)),
        'within_10pct': float(100 * np.mean(ape <= 0.10)),
    }


results = {name: metrics(p) for name, p in preds.items()}
base_err = np.abs(preds['Median of same config'] - y_bdt)
for name, p in preds.items():
    if name != 'Median of same config':
        results[name]['wilcoxon_p_vs_baseline'] = float(wilcoxon(np.abs(p - y_bdt), base_err).pvalue)

# Bootstrap 95% interval for each model's MAE (resampling the held-out errors)
rng = np.random.default_rng(SEED)
idx = rng.integers(0, len(good), size=(2000, len(good)))
for name, p in preds.items():
    boot = np.abs(p - y_bdt)[idx].mean(axis=1)
    results[name]['MAE_95ci'] = [float(np.percentile(boot, 2.5)), float(np.percentile(boot, 97.5))]

# Error by chip group (is the model worse on rarer, newer machines?)
groups = good['chip'].map(lambda c: 'M1 family' if c.startswith('M1') else 'M2' if c == 'M2' else 'M3 and later / Pro chips')
by_group = {}
for g in groups.unique():
    m = (groups == g).to_numpy()
    by_group[g] = {'n': int(m.sum()), **{name: float(np.mean(np.abs(p[m] - y_bdt[m]))) for name, p in preds.items()}}

best = min((n for n in MODELS), key=lambda n: results[n]['MAE_bdt'])

# ---------------------------------------------------------------- ridge coefficients (explanations)
Xall, fill_all = features(good)
final_ridge = ridge().fit(Xall, y_log)
scaler, reg = final_ridge.named_steps['standardscaler'], final_ridge.named_steps['ridge']
coef_raw = reg.coef_ / scaler.scale_  # effect of +1 unit of each feature on log price
effects = {f: float(100 * (math.exp(c) - 1)) for f, c in zip(Xall.columns, coef_raw)}

# ---------------------------------------------------------------- price warning
# A listing is flagged when its price is far from the model's prediction. Threshold is set on the
# leave-one-out residuals of normal ads (robust z-score using the median absolute deviation).
warn_model = ridge if best == 'Ridge regression' else {'Random forest': forest, 'XGBoost': xgb}.get(best, ridge)
res = np.log(y_bdt) - np.log(preds[best] if best != 'Median of same config' else preds['Ridge regression'])
mad = float(np.median(np.abs(res - np.median(res))) * 1.4826)
Z = 2.5
flag_normal = np.abs(res - np.median(res)) / mad > Z
Xf, _ = features(faulty, fill_all)
fault_model = warn_model().fit(Xall, y_log)
fault_res = np.log(faulty['asking_price_bdt'].to_numpy()) - fault_model.predict(Xf)
flag_faulty = (fault_res - np.median(res)) / mad < -Z
warning = {
    'model': best if best != 'Median of same config' else 'Ridge regression',
    'robust_sd_of_log_residual': mad,
    'threshold_z': Z,
    'normal_ads_flagged': int(flag_normal.sum()),
    'normal_ads': int(len(good)),
    'false_alarm_rate_pct': float(100 * flag_normal.mean()),
    'faulty_ads_flagged_too_cheap': int(flag_faulty.sum()),
    'faulty_ads': int(len(faulty)),
    'flagged_normal_ids': good.loc[flag_normal, 'id'].tolist(),
    'faulty_detail': [
        {'id': r['id'], 'price': int(r['asking_price_bdt']), 'predicted': int(round(math.exp(p))), 'flagged': bool(f)}
        for (_, r), p, f in zip(faulty.iterrows(), fault_model.predict(Xf), flag_faulty)
    ],
}

# ---------------------------------------------------------------- save
summary = {
    'dataset': {'ads': int(len(raw)), 'train_test': int(len(good)), 'faulty': int(len(faulty)),
                'collected_on': str(raw['collected_on'].iloc[0])},
    'method': 'leave-one-out; log-price target for ridge/forest/XGBoost; fixed hyper-parameters',
    'results': results, 'by_chip_group': by_group, 'best_by_MAE': best,
    'ridge_effect_pct_per_unit': effects, 'price_warning': warning,
}
(OUT / 'price_experiment.json').write_text(json.dumps(summary, indent=2))
pd.DataFrame({'id': good['id'], 'asking': y_bdt, **{n: np.round(p) for n, p in preds.items()}}).to_csv(OUT / 'price_loo_predictions.csv', index=False)

# Ridge model exported for the app (TypeScript can compute the same prediction)
(OUT / 'price_model_ridge.json').write_text(json.dumps({
    'trained_on': f"{len(good)} Bikroy asking prices, {summary['dataset']['collected_on']}",
    'target': 'ln(asking_price_bdt)',
    'features': list(Xall.columns), 'mean': scaler.mean_.tolist(), 'scale': scaler.scale_.tolist(),
    'coef': reg.coef_.tolist(), 'intercept': float(reg.intercept_), 'fill': fill_all,
    'now_year': NOW, 'warning_sd': mad, 'warning_z': Z,
}, indent=1))

# ---------------------------------------------------------------- figure: predicted vs asking (best model)
fig, ax = plt.subplots(figsize=(5.2, 4.2), dpi=200)
p = preds[best] / 1000
a = y_bdt / 1000
lim = [min(a.min(), p.min()) * 0.9, max(a.max(), p.max()) * 1.05]
ax.plot(lim, lim, color='#9aa0a6', lw=1, zorder=1)
ax.fill_between(lim, [x * 0.9 for x in lim], [x * 1.1 for x in lim], color='#e8eaed', zorder=0, label='within ±10%')
ax.scatter(a, p, s=14, color='#1a73e8', edgecolor='white', linewidth=0.5, zorder=2, label=f'{best} (held-out)')
ax.set_xlim(lim); ax.set_ylim(lim)
ax.set_xlabel('Asking price (thousand BDT)'); ax.set_ylabel('Predicted price (thousand BDT)')
ax.set_title(f'Leave-one-out predictions, {len(good)} used MacBooks', fontsize=10)
for s in ('top', 'right'):
    ax.spines[s].set_visible(False)
ax.legend(frameon=False, fontsize=8, loc='upper left')
fig.tight_layout()
fig.savefig(OUT / 'price_pred_vs_actual.png')

# ---------------------------------------------------------------- print
print(f"\n{'Model':24} {'MAE':>8} {'95% CI':>17} {'RMSE':>8} {'MAPE':>6} {'medAPE':>7} {'≤10%':>6} {'p vs base':>9}")
for n, r in results.items():
    ci = f"{r['MAE_95ci'][0]:,.0f}–{r['MAE_95ci'][1]:,.0f}"
    pv = f"{r['wilcoxon_p_vs_baseline']:.3f}" if 'wilcoxon_p_vs_baseline' in r else '—'
    print(f"{n:24} {r['MAE_bdt']:8,.0f} {ci:>17} {r['RMSE_bdt']:8,.0f} {r['MAPE_pct']:5.1f}% {r['median_APE_pct']:6.1f}% {r['within_10pct']:5.0f}% {pv:>9}")
print('\nMAE by chip group:')
for g, v in by_group.items():
    print(f"  {g:26} n={v['n']:3}  " + '  '.join(f"{k.split()[0]} {v[k]:,.0f}" for k in MODELS))
print('\nRidge: % price change per unit:', {k: round(v, 1) for k, v in effects.items()})
print('\nPrice warning:', {k: v for k, v in warning.items() if k not in ('faulty_detail',)})
for d in warning['faulty_detail']:
    print('  faulty', d)
