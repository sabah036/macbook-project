# Used-MacBook price experiment (12 Dec 2026)

Re-run: `ml/.venv/bin/python ml/price_experiment.py` (about 2 minutes). Setup once:
`python3 -m venv ml/.venv && ml/.venv/bin/pip install "scikit-learn<1.7" "xgboost<3" pandas matplotlib` (macOS also needs `brew install libomp`).

**Data.** 166 Bikroy asking prices for used Apple-silicon MacBooks (`data/market/used_listings_bikroy.csv`).
151 were used for training and testing; 13 faulty ads were kept aside to test the price warning, and 2 ads without RAM/storage were dropped.

**Method.** Leave-one-out: each ad is predicted by a model trained on the other 150. Ridge, random forest and XGBoost predict ln(price). Their settings were fixed before running and not tuned on the test results. The baseline is what a seller does by hand: the median price of the same family, chip, RAM and storage. Features are those known at intake: chip generation and tier, Air/Pro, screen size, RAM, storage, age, battery %, cycle count (with missing-value flags), and wording in the ad (like new, wear, box, refurbished).

| Model | MAE (BDT) | 95% CI | RMSE | MAPE | Median APE | Within ±10% | Wilcoxon p vs baseline |
|---|---:|---:|---:|---:|---:|---:|---:|
| Median of same config | 15,247 | 11,676–19,799 | 30,281 | 13.6% | 9.2% | 53% | — |
| **Ridge regression** | **9,050** | 7,608–10,682 | **12,834** | **9.6%** | **7.1%** | **64%** | 0.001 |
| Random forest | 10,692 | 8,598–13,336 | 18,603 | 10.8% | 7.4% | 62% | 0.056 |
| XGBoost | 10,064 | 8,218–12,418 | 16,607 | 10.4% | 7.3% | 64% | 0.008 |

MAE by chip group:

| Group | n | Median | Ridge | Forest | XGBoost |
|---|---:|---:|---:|---:|---:|
| M1 family | 86 | 9,707 | 7,944 | 9,057 | 9,144 |
| M2 | 30 | 10,930 | 9,819 | 8,916 | 8,150 |
| M3 and later, Pro chips | 35 | 32,558 | 11,109 | 16,232 | 13,963 |

**Reading.** Ridge cuts the typical error by about 40% against the hand method (৳15.2k → ৳9.1k). The difference is significant (p = 0.001). With 151 rows the simple linear model beats the tree ensembles, whose advantage shows only on M2, where data is denser. The baseline fails on rare configurations (M3 and later), because there is often no identical ad to copy. The regression can still combine what it learned from the other machines.

**What moves the price (ridge, other things equal):**
- Pro instead of Air: +21%
- Doubling the RAM: +20%
- One chip generation newer: +7%
- Each extra inch of screen: +9%
- Doubling the storage: +8%
- Each year older: −5%
- "Like new" wording: +4%
- Wear mentioned: −3%

Ignore the refurbished coefficient: only 1 ad is refurbished.

**Price warning.** A price is flagged when it is more than 2.5 robust standard deviations from the ridge prediction (robust SD of the log error = 0.105, so roughly ±26%).
- **Normal ads:** 9 of 151 flagged, a 6% false-alarm rate. Several are real oddities, such as an M1 Air at ৳42k and an M1 13" Pro at ৳1.15 lakh.
- **Faulty ads:** 7 of 13 flagged as too cheap. The 6 missed have minor faults that sellers barely discount: a dead Delete key, broken Touch ID, a display ribbon, a small crack.

**Limits.**
- These are asking prices, not sale prices.
- It is one snapshot from one site.
- Newer and Pro-chip machines are few (M5: 2 ads), so errors there are least certain.
- Condition comes from the seller's own words.

Files:
- `price_experiment.json`: all metrics.
- `price_loo_predictions.csv`: every held-out prediction.
- `price_model_ridge.json`: the fitted model, ready to port to the app.
- `price_pred_vs_actual.png`: the figure.
