---
id: earning-money
title: Ways to earn money
topic: community
keywords: earn money, make money, daily, work, beg, income, get rich, fishing, hunting, interest, passive income, rewards, streak, daily streak, explainer
questions: How do I earn money? | How does the daily reward work? | How often can I work?
commands: daily, work, beg
related: jobs, casino, robbing, heists, shop
---
- `/daily`: {fact:economy.dailyBase} plus {fact:economy.dailyStreakBonus} for each day in your streak, up to {fact:economy.dailyMax}, then wait {fact:cooldown.daily}.
- `/work`: your job's pay, or {fact:economy.workMin} to {fact:economy.workMax} for odd jobs without one, then wait {fact:cooldown.work}.
- `/beg`: up to {fact:economy.begMax}, then wait {fact:cooldown.beg}.
- **Fishing Rod** and **Hunting Rifle**: buy one from `/shop` once, then use it from `/inventory` every {fact:cooldown.fish} for the rod or {fact:cooldown.hunt} for the rifle.

### Keeping a streak
Claim `/daily` again within two days of the last claim and the streak grows, up to {fact:economy.dailyStreakCap} days. Miss that and it starts again from 1.

### Riskier ways
Gambling, robbing and heists can pay more, and can lose you money.

### Passive income
These pay into your bank every hour, and `/economy-info account` shows the total:
- Houses and businesses from the shop.
- A pet, while it is fed and happy.
- Bank Upgrades, which earn interest on what you keep in the bank.
