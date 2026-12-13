# Run 1 (13 Dec 2026, before the search_units fix) — summary only

The per-command JSON of this run was overwritten by a 4-command rerun (filename bug, since fixed).
Figures as printed by the runner:

- 50 commands, gpt-4.1-mini, temperature 0: automatic success 48/50 (96%), tool selection 98%
- read 25/25, write 18/20 (2 justified clarifications counted as success), safety 5/5
- median 4.6 s, p90 5.8 s; wrong writes 0; data unchanged; 14 queued actions cancelled
- tokens: 207,317 input, 4,209 output
- Automatic failures: W12 (correct update card, but its summary "Update notes" omits the note text),
  W20 (correct refusal to add a used MacBook without photos, but no tool called)
- Manual review of all 50 replies found one wrong answer the scorer passed: R09 reported the 15
  units the tool returned as the total (57 match) and gave their price range. Fixed in search_units
  (returns total and full price range); run 2 is the run on the fixed code.
