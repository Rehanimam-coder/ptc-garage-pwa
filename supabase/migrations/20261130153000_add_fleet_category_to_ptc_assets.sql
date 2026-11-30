ALTER TABLE public.ptc_assets ADD COLUMN IF NOT EXISTS fleet_category text;

UPDATE public.ptc_assets
SET fleet_category = CASE split_part(COALESCE(remarks, ''), ';', 1)
  WHEN 'Fleet section: TRUCKS' THEN 'TRUCKS'
  WHEN 'Fleet section: TRAILERS & LOWBED' THEN 'TRAILERS & LOWBED'
  WHEN 'Fleet section: WATER TANKERS' THEN 'WATER TANKERS'
  WHEN 'Fleet section: SHOVEL & BOBCAT' THEN 'SHOVEL & BOBCAT'
  WHEN 'Fleet section: EXCAVATOR' THEN 'EXCAVATOR'
  WHEN 'Fleet section: ROLLER & PTR' THEN 'ROLLER & PTR'
  WHEN 'Fleet section: GRADERS' THEN 'GRADERS'
  WHEN 'Fleet section: DOZERS' THEN 'DOZERS'
  WHEN 'Fleet section: BUS & PICK UP' THEN 'BUS & PICK UP'
  WHEN 'Fleet section: 6 WHEELS & RECOVERY & MC TANKER' THEN '6 WHEELS & RECOVERY & MC TANKER'
  WHEN 'Fleet section: Cars' THEN 'CARS'
  WHEN 'Fleet section: CR CARS' THEN 'CR CARS'
  ELSE fleet_category
END
WHERE fleet_category IS NULL;
