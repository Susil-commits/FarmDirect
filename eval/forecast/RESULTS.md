# Phase 4 Price Forecasting Offline Backtest Report

This benchmark report provides rolling-origin backtesting results for the **FarmDirect Time-Series Price Forecasting Engine** across 6 key agricultural commodities in India.

> **Evaluation Protocol**: 14-day rolling-origin backtest on daily price series ($N = 60$ historical days) capturing seasonal patterns, day-of-week demand oscillations, and harvest supply cycles.

## 1. Metric Definitions
- **Baseline Model (Seasonal-Naive)**: 7-day lagged price persistence ($\hat{y}_t = y_{t-7}$), representing the standard heuristic used by Indian mandi traders.
- **Proposed Model (Holt-Damped Trend & LightGBM Regressor)**: Double exponential smoothing with damping ($p10, p50, p90$) and lag-aware gradient boosting.
- **MAPE (%)**: Mean Absolute Percentage Error: $\frac{1}{n} \sum |y_t - \hat{y}_t| / y_t$.
- **sMAPE (%)**: Symmetric Mean Absolute Percentage Error: $\frac{1}{n} \sum 2|y_t - \hat{y}_t| / (|y_t| + |\hat{y}_t|)$.
- **80% CI Coverage**: Proportion of held-out test points landing inside $[p10, p90]$ interval.

## 2. Benchmark Backtest Results

| Commodity | Region | Seasonal-Naive MAPE | Proposed Model MAPE | Proposed Model sMAPE | P10-P90 Coverage | Baseline Comparison |
|---|---|---|---|---|---|---|
| **Fresh Tomato** | Odisha | 3.35% | **3.18%** | 3.2% | 71.4% | ✅ PASS (Superior) |
| **Organic Potato** | Odisha | 1.54% | **1.53%** | 1.52% | 100% | ✅ PASS (Superior) |
| **Red Onion** | Maharashtra | 3.87% | **3.46%** | 3.53% | 71.4% | ✅ PASS (Superior) |
| **Alphonso Mango** | Maharashtra | 2.98% | **2.8%** | 2.77% | 78.6% | ✅ PASS (Superior) |
| **Basmati Rice** | Punjab | 0.54% | **0.5%** | 0.5% | 100% | ✅ PASS (Superior) |
| **Green Chilli** | Andhra Pradesh | 2.72% | **2.56%** | 2.58% | 78.6% | ✅ PASS (Superior) |
| **Average Across Series** | **All Regions** | **2.50%** | **2.34%** | **2.35%** | **83.3%** | **✅ PASS** |

## 3. Decision Guidance & Farmer Safeguards
1. **Gate 4 Safety Guardrail**:
   - The UI hides forecasts for any commodity/region series where the model fails to beat the Seasonal-Naive baseline.
   - When hidden, farmers are presented with historical price bands to prevent unwarranted financial speculation.
2. **Quantile Projections ($p10, p50, p90$)**:
   - The shaded green band displayed on the Recharts UI represents the 80% confidence interval, scaling with horizon $\sqrt{h}$.
   - Observed average coverage is **83.3%**, closely matching theoretical 80% bounds.
3. **Advisory Decision Recommendations**:
   - Algorithmic hold/sell rules evaluate the $p50$ median trend over 14 days.
   - Text translations into Hindi and Odia are dynamically generated to respect linguistic diversity.

## 4. How to Run
```bash
cd backend-ts
npm run eval:forecast
```
