-- GoalCron seed example. Replace the hash with one produced by src/lib.ts hashPassword().
-- Insert the admin user (email + password hash), wallet, the 4 default plans and settings.
INSERT INTO users (id,name,email,phone,country,password_hash,role,referral_code,is_verified,verification_method,created_at)
VALUES ('usr_admin_goalcron','GoalCron Admin','admin@example.com','+10000000000','Nigeria','<pbkdf2-salt$hash>','admin','ADMIN01',1,'email',strftime('%s','now'))
ON CONFLICT(email) DO UPDATE SET password_hash=excluded.password_hash, role='admin', is_verified=1;

INSERT INTO wallets (user_id,deposit_balance,withdrawal_balance,updated_at)
VALUES ('usr_admin_goalcron',0,0,strftime('%s','now')) ON CONFLICT(user_id) DO NOTHING;

INSERT INTO plans (id,name,rate_percent,min_matches,max_matches,description,active,sort_order,created_at) VALUES
 ('plan_cron_1','Cron 1',19,5,10,'All selected clubs to Win OR all to Lose. Earn Capital × 19% × total selected matches.',1,1,strftime('%s','now')),
 ('plan_cron_2','Cron 2',10,15,25,'All selected clubs to Win OR all to Lose. Earn Capital × 10% × total selected matches.',1,2,strftime('%s','now')),
 ('plan_cron_3','Cron 3',7,30,50,'All selected clubs to Win OR all to Lose. Earn Capital × 7% × total selected matches.',1,3,strftime('%s','now')),
 ('plan_cron_4','Cron 4',4,50,999,'All selected clubs to Win OR all to Lose. Earn Capital × 4% × total selected matches.',1,4,strftime('%s','now'))
ON CONFLICT(id) DO NOTHING;
