-- What the app starts with: the employer, its shop, leave as the Employment Act 1955 sets it, and public holidays.
INSERT INTO company (id, name, legal_name, leave_records_from) VALUES (1, 'Cake Jalan Tiung', 'CJT Bakery Sdn. Bhd.', 2027);
--> statement-breakpoint
INSERT INTO outlets (id, name, address) VALUES ('seksyen-4', 'Seksyen 4', '9, Jln Sukun 4/7, Seksyen 4, 40000 Shah Alam, Selangor');
--> statement-breakpoint
-- Tiers are days a year for under 2, 2 to 5, and 5 or more years of service.
-- Annual: section 60E. Sick and hospital: section 60F. Maternity: section 37. Paternity: section 60FA.
INSERT INTO leave_types (id, name, is_paid, tiers, is_earned_monthly, carries_over, counts_calendar_days, min_service_months, needs_paper, hint, position) VALUES
  ('annual', 'Annual leave', 1, '[8,12,16]', 1, 1, 0, 0, 0, 'Earned month by month through the year.', 1),
  ('sick', 'Sick leave', 1, '[14,18,22]', 0, 0, 0, 0, 1, 'Attach the medical certificate. You can add it later.', 2),
  ('hospital', 'Hospital leave', 1, '[60,60,60]', 0, 0, 0, 0, 1, 'When you are admitted. Attach the hospital’s letter.', 3),
  ('maternity', 'Maternity leave', 1, '[98,98,98]', 0, 0, 1, 0, 1, '98 days in a row for each birth, rest days and holidays included.', 4),
  ('paternity', 'Paternity leave', 1, '[7,7,7]', 0, 0, 1, 12, 1, '7 days in a row from the birth, after a year of service.', 5),
  ('replacement', 'Replacement leave', 1, '[0,0,0]', 0, 0, 0, 0, 0, 'Days your manager has added for you.', 6),
  ('unpaid', 'Unpaid leave', 0, NULL, 0, 0, 0, 0, 0, 'Comes off your pay for the month.', 7);
--> statement-breakpoint
-- 2027: "Jadual Hari Kelepasan Am Persekutuan dan Negeri 2027", Jabatan Perdana Menteri, the Selangor column.
-- The two of December 2026 fall on the same date every year.
INSERT INTO holidays (day, name, is_tentative) VALUES
  ('2026-12-11', 'Birthday of the Sultan of Selangor', 0),
  ('2026-12-25', 'Christmas Day', 0),
  ('2027-01-01', 'New Year’s Day', 0),
  ('2027-01-22', 'Thaipusam', 0),
  ('2027-02-06', 'Chinese New Year', 0),
  ('2027-02-07', 'Chinese New Year, second day', 0),
  ('2027-02-24', 'Nuzul Al-Quran', 0),
  ('2027-03-10', 'Hari Raya Puasa', 1),
  ('2027-03-11', 'Hari Raya Puasa, second day', 1),
  ('2027-05-01', 'Labour Day', 0),
  ('2027-05-17', 'Hari Raya Qurban', 1),
  ('2027-05-20', 'Wesak Day', 0),
  ('2027-06-06', 'Awal Muharram', 0),
  ('2027-06-07', 'Birthday of the Yang di-Pertuan Agong', 0),
  ('2027-08-15', 'Maulidur Rasul', 0),
  ('2027-08-31', 'National Day', 0),
  ('2027-09-16', 'Malaysia Day', 0),
  ('2027-10-28', 'Deepavali', 1),
  ('2027-12-11', 'Birthday of the Sultan of Selangor', 0),
  ('2027-12-25', 'Christmas Day', 0);
