-- Sealed (brand-new) condition + MacBooks released after the original catalogue.
-- Source: Apple Tech Specs pages, read 2026-12-10.
alter type condition_grade add value if not exists 'sealed' before 'mint';

insert into mac_models (id, family, size_in, release_label, release_year, release_month, model_identifier,
  chips, cpu_core_options, gpu_core_options, ram_options, storage_options, colours, display_in, default_charger_w)
values
  ('mba-13-m4-2025', 'MacBook Air', 13.6, '2025', 2025, 3, '', '["M4"]'::jsonb, '[10]'::jsonb, '[8,10]'::jsonb, '[16,24,32]'::jsonb, '[256,512,1024,2048]'::jsonb, '["Sky Blue","Midnight","Starlight","Silver"]'::jsonb, 13.6, 30),
  ('mba-15-m4-2025', 'MacBook Air', 15.3, '2025', 2025, 3, '', '["M4"]'::jsonb, '[10]'::jsonb, '[10]'::jsonb, '[16,24,32]'::jsonb, '[256,512,1024,2048]'::jsonb, '["Sky Blue","Midnight","Starlight","Silver"]'::jsonb, 15.3, 35),
  ('mbp-14-m5-2025', 'MacBook Pro', 14.2, 'M5, 2025', 2025, 10, '', '["M5"]'::jsonb, '[10]'::jsonb, '[10]'::jsonb, '[16,24,32]'::jsonb, '[512,1024,2048,4096]'::jsonb, '["Space Black","Silver"]'::jsonb, 14.2, 70),
  ('mba-13-m5-2026', 'MacBook Air', 13.6, '2026', 2026, 3, '', '["M5"]'::jsonb, '[10]'::jsonb, '[8,10]'::jsonb, '[16,24,32]'::jsonb, '[512,1024,2048,4096]'::jsonb, '["Sky Blue","Midnight","Starlight","Silver"]'::jsonb, 13.6, 40),
  ('mba-15-m5-2026', 'MacBook Air', 15.3, '2026', 2026, 3, '', '["M5"]'::jsonb, '[10]'::jsonb, '[10]'::jsonb, '[16,24,32]'::jsonb, '[512,1024,2048,4096]'::jsonb, '["Sky Blue","Midnight","Starlight","Silver"]'::jsonb, 15.3, 40),
  ('mbp-14-m5pro-2026', 'MacBook Pro', 14.2, '2026', 2026, 3, '', '["M5 Pro","M5 Max"]'::jsonb, '[15,18]'::jsonb, '[16,20,32,40]'::jsonb, '[24,36,48,64,128]'::jsonb, '[1024,2048,4096,8192]'::jsonb, '["Space Black","Silver"]'::jsonb, 14.2, 70),
  ('mbp-16-m5pro-2026', 'MacBook Pro', 16.2, '2026', 2026, 3, '', '["M5 Pro","M5 Max"]'::jsonb, '[18]'::jsonb, '[20,32,40]'::jsonb, '[24,36,48,64,128]'::jsonb, '[1024,2048,4096,8192]'::jsonb, '["Space Black","Silver"]'::jsonb, 16.2, 140),
  ('mbp-14-m5pro-xdr-2026', 'MacBook Pro', 14.2, 'PROLED XDR, 2026', 2026, 1, '', '["M5 Pro","M5 Max"]'::jsonb, '[15,18]'::jsonb, '[16,20,32,40]'::jsonb, '[24,36,48,64,128]'::jsonb, '[1024,2048,4096,8192,16384]'::jsonb, '["Space Black","Silver"]'::jsonb, 14.2, 70),
  ('mbp-16-m5pro-xdr-2026', 'MacBook Pro', 16.2, 'PROLED XDR, 2026', 2026, 1, '', '["M5 Pro","M5 Max"]'::jsonb, '[18]'::jsonb, '[20,32,40]'::jsonb, '[24,36,48,64,128]'::jsonb, '[1024,2048,4096,8192,16384]'::jsonb, '["Space Black","Silver"]'::jsonb, 16.2, 140),
  ('mbp-14-m6-2026', 'MacBook Pro', 14.2, 'M6, 2026', 2026, 1, '', '["M6"]'::jsonb, '[12]'::jsonb, '[12]'::jsonb, '[16,24,32]'::jsonb, '[1024,2048,4096]'::jsonb, '["Space Black","Silver"]'::jsonb, 14.2, 70)
on conflict (id) do nothing;

-- M3 Max 14-core supports 96 GB
update mac_models set ram_options = '[8,16,18,24,36,48,64,96,128]'::jsonb where id = 'mbp-14-m3-2023';
update mac_models set ram_options = '[18,36,48,64,96,128]'::jsonb where id = 'mbp-16-m3-2023';
