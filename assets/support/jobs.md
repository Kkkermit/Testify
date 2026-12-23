---
id: jobs
title: Jobs and working
topic: community
keywords: job, jobs, work, career, cashier, programmer, doctor, delivery driver, salary, pay, job level, promotion, raise
questions: How do I get a job? | How much does work pay? | How do I change my job? | How do I level up my job?
commands: work, shop
related: earning-money, shop
---
`/work` pays out, then you wait {fact:cooldown.work} before working again.

### Getting a job
Open `/shop` and choose **Jobs**. Each job lists its pay and what it needs. Some, such as programmer and doctor, need a laptop from the shop first.

### Job levels
Every {fact:economy.shiftsPerLevel} shifts in the same job take you up a level, to level {fact:economy.jobMaxLevel} at most, and each level adds {fact:economy.jobLevelBonus} of the job's pay. A new job starts at level 1 again, so the shop asks first if that would cost you a level.

### Odd jobs
Without a job, `/work` finds you odd jobs paying {fact:economy.workMin} to {fact:economy.workMax}.

> **Tip:** `/economy-info account` shows your current job and its level.
