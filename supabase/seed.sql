-- Seed curated MacBook model catalogue (Intel 2019-2020 + Apple Silicon M1-M4) and sample suppliers

INSERT INTO suppliers (id, name, contact, notes) VALUES
  ('11111111-1111-1111-1111-111111111101', 'Dhaka Direct Imports', '+8801700000001', 'Primary US/JP bulk MacBook supplier'),
  ('11111111-1111-1111-1111-111111111102', 'UK Refurb Hub', '+8801800000002', 'UK keyboard & EU units')
ON CONFLICT DO NOTHING;

INSERT INTO mac_models (
  id, family, size_in, release_label, release_year, release_month, model_identifier,
  chips, cpu_core_options, gpu_core_options, ram_options, storage_options, colours, display_in, default_charger_w
) VALUES
  (
    'mba-13-m1-2020', 'MacBook Air', 13.3, 'M1, 2020', 2020, 11, 'MacBookAir10,1',
    '["M1"]', '[8]', '[7, 8]', '[8, 16]', '[256, 512, 1024, 2048]',
    '["Space Gray", "Silver", "Gold"]', 13.3, 30
  ),
  (
    'mba-13-m2-2022', 'MacBook Air', 13.6, '2022', 2022, 7, 'Mac14,2',
    '["M2"]', '[8]', '[8, 10]', '[8, 16, 24]', '[256, 512, 1024, 2048]',
    '["Midnight", "Starlight", "Space Gray", "Silver"]', 13.6, 30
  ),
  (
    'mba-15-m2-2023', 'MacBook Air', 15.3, '2023', 2023, 6, 'Mac14,15',
    '["M2"]', '[8]', '[10]', '[8, 16, 24]', '[256, 512, 1024, 2048]',
    '["Midnight", "Starlight", "Space Gray", "Silver"]', 15.3, 35
  ),
  (
    'mba-13-m3-2024', 'MacBook Air', 13.6, '2024', 2024, 3, 'Mac15,12',
    '["M3"]', '[8]', '[8, 10]', '[8, 16, 24]', '[256, 512, 1024, 2048]',
    '["Midnight", "Starlight", "Space Gray", "Silver"]', 13.6, 30
  ),
  (
    'mba-15-m3-2024', 'MacBook Air', 15.3, '2024', 2024, 3, 'Mac15,13',
    '["M3"]', '[8]', '[10]', '[8, 16, 24]', '[256, 512, 1024, 2048]',
    '["Midnight", "Starlight", "Space Gray", "Silver"]', 15.3, 35
  ),
  (
    'mbp-13-m1-2020', 'MacBook Pro', 13.3, 'M1, 2020', 2020, 11, 'MacBookPro17,1',
    '["M1"]', '[8]', '[8]', '[8, 16]', '[256, 512, 1024, 2048]',
    '["Space Gray", "Silver"]', 13.3, 61
  ),
  (
    'mbp-13-m2-2022', 'MacBook Pro', 13.3, '2022', 2022, 6, 'Mac14,7',
    '["M2"]', '[8]', '[10]', '[8, 16, 24]', '[256, 512, 1024, 2048]',
    '["Space Gray", "Silver"]', 13.3, 67
  ),
  (
    'mbp-14-m1-2021', 'MacBook Pro', 14.2, '2021', 2021, 10, 'MacBookPro18,3',
    '["M1 Pro", "M1 Max"]', '[8, 10]', '[14, 16, 24, 32]', '[16, 32, 64]', '[512, 1024, 2048, 4096, 8192]',
    '["Space Gray", "Silver"]', 14.2, 67
  ),
  (
    'mbp-16-m1-2021', 'MacBook Pro', 16.2, '2021', 2021, 10, 'MacBookPro18,1',
    '["M1 Pro", "M1 Max"]', '[10]', '[16, 24, 32]', '[16, 32, 64]', '[512, 1024, 2048, 4096, 8192]',
    '["Space Gray", "Silver"]', 16.2, 140
  ),
  (
    'mbp-14-m2-2023', 'MacBook Pro', 14.2, '2023', 2023, 1, 'Mac14,9',
    '["M2 Pro", "M2 Max"]', '[10, 12]', '[16, 19, 30, 38]', '[16, 32, 64, 96]', '[512, 1024, 2048, 4096, 8192]',
    '["Space Gray", "Silver"]', 14.2, 67
  ),
  (
    'mbp-16-m2-2023', 'MacBook Pro', 16.2, '2023', 2023, 1, 'Mac14,10',
    '["M2 Pro", "M2 Max"]', '[12]', '[19, 30, 38]', '[16, 32, 64, 96]', '[512, 1024, 2048, 4096, 8192]',
    '["Space Gray", "Silver"]', 16.2, 140
  ),
  (
    'mbp-14-m3-2023', 'MacBook Pro', 14.2, 'Nov 2023', 2023, 11, 'Mac15,3',
    '["M3", "M3 Pro", "M3 Max"]', '[8, 11, 12, 14, 16]', '[10, 14, 18, 30, 40]', '[8, 16, 18, 24, 36, 48, 64, 128]', '[512, 1024, 2048, 4096, 8192]',
    '["Space Gray", "Space Black", "Silver"]', 14.2, 70
  ),
  (
    'mbp-16-m3-2023', 'MacBook Pro', 16.2, 'Nov 2023', 2023, 11, 'Mac15,7',
    '["M3 Pro", "M3 Max"]', '[12, 14, 16]', '[18, 30, 40]', '[18, 36, 48, 64, 128]', '[512, 1024, 2048, 4096, 8192]',
    '["Space Black", "Silver"]', 16.2, 140
  ),
  (
    'mbp-14-m4-2024', 'MacBook Pro', 14.2, 'Nov 2024', 2024, 11, 'Mac16,1',
    '["M4", "M4 Pro", "M4 Max"]', '[10, 12, 14, 16]', '[10, 16, 20, 32, 40]', '[16, 24, 32, 36, 48, 64, 128]', '[512, 1024, 2048, 4096, 8192]',
    '["Space Black", "Silver"]', 14.2, 70
  ),
  (
    'mbp-16-m4-2024', 'MacBook Pro', 16.2, 'Nov 2024', 2024, 11, 'Mac16,5',
    '["M4 Pro", "M4 Max"]', '[14, 16]', '[20, 32, 40]', '[24, 36, 48, 64, 128]', '[512, 1024, 2048, 4096, 8192]',
    '["Space Black", "Silver"]', 16.2, 140
  ),
  (
    'mbp-13-intel-2020', 'MacBook Pro', 13.3, '2020', 2020, 5, 'MacBookPro16,2',
    '["Intel i5", "Intel i7"]', '[4]', '[0]', '[8, 16, 32]', '[256, 512, 1024, 2048, 4096]',
    '["Space Gray", "Silver"]', 13.3, 61
  ),
  (
    'mbp-16-intel-2019', 'MacBook Pro', 16.0, '2019', 2019, 11, 'MacBookPro16,1',
    '["Intel i7", "Intel i9"]', '[6, 8]', '[0]', '[16, 32, 64]', '[512, 1024, 2048, 4096, 8192]',
    '["Space Gray", "Silver"]', 16.0, 96
  ),
  (
    'mba-13-intel-2020', 'MacBook Air', 13.3, '2020', 2020, 3, 'MacBookAir9,1',
    '["Intel i3", "Intel i5", "Intel i7"]', '[2, 4]', '[0]', '[8, 16]', '[256, 512, 1024, 2048]',
    '["Space Gray", "Silver", "Gold"]', 13.3, 30
  )
ON CONFLICT (id) DO NOTHING;
