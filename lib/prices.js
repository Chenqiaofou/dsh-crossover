/**
 * List prices in US dollars per million tokens, as of 2026-12-23. Written by scripts/prices.js.
 * model input output cache-read cache-write, then the same four for requests above a number of tokens
 */
export const PRICES = `
chat-latest 5 30 0.5 0
claude-fable-5 10 50 1 12.5
claude-fable-5-1 10 50 0.25 12.5
claude-fable-5-2 8 40 0.2 10
claude-haiku-4-5 1 5 0.1 1.25
claude-haiku-4-5-20251001 1 5 0.1 1.25
claude-haiku-5-5 0.1 0.5 0.01 0.125 100000 0.5 2.5 0.05 0.625
claude-opus-4-5 5 25 0.5 6.25
claude-opus-4-5-20251101 5 25 0.5 6.25
claude-opus-4-6 5 25 0.5 6.25
claude-opus-4-7 5 25 0.5 6.25
claude-opus-4-8 5 25 0.5 6.25
claude-opus-5 5 25 0.5 6.25
claude-opus-5-5 4 20 0.2 5
claude-sonnet-4-6 3 15 0.3 3.75
claude-sonnet-5 2 10 0.2 2.5
claude-sonnet-5-5 2 10 0.1 2.5
codestral-2508 0.3 0.9 0.03 0
codestral-latest 0.3 0.9 0.03 0
deep-research-max-preview-04-2026 2 12 0.2 0 200000 4 18 0.4 0
deep-research-preview-04-2026 2 12 0.2 0 200000 4 18 0.4 0
deepseek-v4-1-flash-1017 0.3 1.2 0.007 0
gemini-2-5-flash 0.3 2.5 0.03 0
gemini-2-5-flash-lite 0.1 0.4 0.01 0
gemini-2-5-pro 0.75 3.75 0.075 0
gemini-3-1-flash-lite 0.25 1.5 0.025 0
gemini-3-1-pro-preview 2 12 0.2 0 200000 4 18 0.4 0
gemini-3-1-pro-preview-customtools 2 12 0.2 0 200000 4 18 0.4 0
gemini-3-5-flash 1.5 9 0.15 0
gemini-3-5-flash-lite 0.3 2.5 0.03 0
gemini-3-6-flash 0.75 3.75 0.075 0
gemini-3-7-flash 0.75 3.75 0.075 0
gemini-3-8-flash 0.75 3.75 0.075 0
gemini-3-flash-preview 0.5 3 0.05 0
gemini-4-argon 4 20 0.2 0
gemini-4-carbon 4 20 0.2 0
gemini-4-hydrogen 1.5 7.5 0.075 0
gemini-4-neon 3 15 0.15 0
gemini-flash-latest 1.5 9 0.15 0
gemini-flash-lite-latest 0.25 1.5 0.025 0
gemini-pro-latest 2 12 0.2 0 200000 4 18 0.4 0
gemini-robotics-er-2-preview 1 5 0.1 0
glm-4-7 0.6 2.2 0.11 0
glm-5-2 1.4 4.4 0.26 0
glm-5-3 1.4 4.4 0.26 0
glm-5-3-flash 0.15 0.5 0.03 0
glm-5-4 1.4 4.4 0.26 0
glm-5-turbo 1.2 4 0.24 0
gpt-4-1 2 8 0.5 0
gpt-4-1-mini 0.4 1.6 0.1 0
gpt-4o 2.5 10 1.25 0
gpt-4o-2024-08-06 2.5 10 1.25 0
gpt-4o-2024-11-20 2.5 10 1.25 0
gpt-4o-mini 0.15 0.6 0.075 0
gpt-5 1.25 10 0.125 0
gpt-5-1 1.25 10 0.125 0
gpt-5-2 1.75 14 0.175 0
gpt-5-2-pro 21 168 0 0
gpt-5-3-codex 1.75 14 0.175 0
gpt-5-4 2.5 15 0.25 0 272000 5 22.5 0.5 0
gpt-5-4-mini 0.75 4.5 0.075 0
gpt-5-4-nano 0.2 1.25 0.02 0
gpt-5-4-pro 30 180 0 0 272000 60 270 0 0
gpt-5-5 5 30 0.5 0 272000 10 45 1 0
gpt-5-5-pro 30 180 0 0 272000 60 270 0 0
gpt-5-6-cyber 12.5 75 1.25 15.625
gpt-5-6-luna 0.2 1.2 0.02 0.25 272000 0.4 1.8 0.04 0.5
gpt-5-6-sol 4 20 0.4 5 272000 8 30 0.8 10
gpt-5-6-terra 2 12 0.2 2.5 272000 4 18 0.4 5
gpt-5-mini 0.25 2 0.025 0
gpt-5-nano 0.05 0.4 0.005 0
gpt-5-pro 15 120 0 0
gpt-6-1-sol 2 10 0.1 2.5 272000 4 15 0.2 5
gpt-6-1-sol-healthcare 2 10 0.1 0 272000 4 15 0.2 0
gpt-6-1-terra 1 5 0.05 1.25 272000 2 7.5 0.1 2.5
gpt-6-2-astra 8 40 0.4 10 272000 16 60 0.8 20
gpt-6-2-astra-healthcare 8 40 0.4 10 272000 16 60 0.8 20
gpt-6-2-sol 2 10 0.1 2.5 272000 4 15 0.2 5
gpt-6-2-sol-healthcare 2 10 0.1 2.5 272000 4 15 0.2 5
gpt-6-astra 10 50 1 12.5 272000 20 75 2 25
gpt-6-astra-healthcare 10 50 1 0 272000 20 75 2 0
gpt-6-cyber 20 100 2 25 272000 40 150 4 50
gpt-6-luna 0.1 0.5 0.01 0.125 272000 0.2 0.75 0.02 0.25
gpt-6-sol 2 10 0.2 2.5 272000 4 15 0.4 5
gpt-daybreak-blue-latest 5 30 0.5 6.25 272000 10 45 1 12.5
gpt-daybreak-red-latest 12.5 75 1.25 15.625
grok-4-3 1.25 2.5 0.2 0 200000 2.5 5 0.4 0
grok-4-5 2 6 0.3 0 200000 4 12 0.6 0
grok-4-6 2 6 0.5 0 200000 4 12 1 0
grok-4-7 2 6 0.5 0 200000 4 12 1 0
kimi-k2-6 0.95 4 0.16 0
kimi-k2-7-code 0.95 4 0.19 0
kimi-k2-7-code-highspeed 1.9 8 0.38 0
kimi-k3 3 15 0.3 0
kimi-k3-1-pro 2 10 0.2 0
kimi-k3-1-pro-highspeed 4 20 0.2 0
ling-3-0-flash 0.075 0.224 0.015 0
ling-3-0-flash-vl 0.075 0.224 0.015 0
ling-3-1-flash 0.3 0.9 0.06 0
magistral-medium-latest 1.5 7.5 0.15 0
mimo-v2-6-flash 0.14 0.28 0.0028 0
mimo-v2-6-pro 0.435 0.87 0.0036 0
mimo-v2-6-pro-ultraspeed 4.35 8.7 0.036 0
minimax-m2-7 0.3 1.2 0.06 0.375
minimax-m2-7-highspeed 0.6 2.4 0.06 0.375
minimax-m3 0.3 1.2 0.06 0 512000 0.6 2.4 0.12 0
minimax-m3-1-flash 0.15 0.6 0.015 0
minimax-m4 0.8 3.1 0.05 0
ministral-14b-2512 0.2 0.2 0.02 0
ministral-14b-latest 0.2 0.2 0.02 0
ministral-3b-2512 0.1 0.1 0.01 0
ministral-3b-latest 0.1 0.1 0.01 0
ministral-8b-2512 0.15 0.15 0.015 0
ministral-8b-latest 0.15 0.15 0.015 0
mistral-large-2512 0.5 1.5 0.05 0
mistral-large-4 0.7 2.1 0.07 0
mistral-large-latest 0.7 2.1 0.07 0
mistral-medium-2604 1.5 7.5 0.15 0
mistral-medium-latest 1.5 7.5 0.15 0
mistral-small-2603 0.15 0.6 0.015 0
mistral-small-latest 0.15 0.6 0.015 0
muse-ember-1-0 0.1 0.5 0.004 0 200000 0.3 1.5 0.012 0
muse-ember-1-1 0.07 0.35 0.002 0
muse-spark-1-1 1.25 4.25 0.15 0
muse-spark-1-2 1.25 4.25 0.15 0
muse-spark-1-2-contributor 0.1 0.2 0.002 0
muse-spark-1-3 1.25 4.25 0.15 0
muse-spark-1-3-contributor 0.1 0.2 0.002 0
muse-wonder-1-0 4 20 0.2 0
o3 2 8 0.5 0
o3-pro 20 80 0 0
voxtral-small-2507 0.1 0.3 0.01 0
voxtral-small-latest 0.1 0.3 0.01 0
zai-glm-5-3 1.4 4.4 0.14 0
zai-glm-5-3-flash 0.15 0.5 0.03 0
zai-glm-5-4 1.4 4.4 0.14 0
`
