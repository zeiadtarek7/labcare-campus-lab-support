-- Demo users with unique salted scrypt (N=32768, r=8, p=3) hashes:
--   student1 / StudentPass1!   (role: student)
--   student2 / StudentPass2!   (role: student)
--   tech1    / TechPass2026!   (role: technician)

INSERT INTO users (id, username, password_hash, role, display_name, created_at) VALUES
  (1, 'student1', 'scrypt$32768$8$3$23ea1a8b939b33b05a85f1c3da4f9759$e850d46ec4e3956de54bd998fe7a6853c7c7f0c369e54dca8346765f386c029d', 'student', 'Salma Hassan', '2026-09-20T09:00:00.000Z'),
  (2, 'student2', 'scrypt$32768$8$3$9db12fdf242ac97e819543236ba15201$04261d0356a7d80dcca6c545424cb94d133f8ea2616466e9fae781d40e89d4e8', 'student', 'Omar El-Sayed', '2026-09-20T09:05:00.000Z'),
  (3, 'tech1', 'scrypt$32768$8$3$c299795a06398ae9084d94fd30a471c3$f9f8ca95e5bb53ca0b39e6c4fb23f25161c8ac0647f337083eb624d9ce953542', 'technician', 'Eng. Karim Abdelrahman', '2026-09-20T09:10:00.000Z');

-- Realistic MSA University engineering & computer science laboratories
INSERT INTO labs (id, code, name, building, floor, capacity) VALUES
  ('C204', 'C204', 'Software Engineering & Databases Lab', 'Building C', 2, 32),
  ('N407', 'N407', 'Computer Networks & Security Lab', 'Building N', 4, 28),
  ('E102', 'E102', 'Digital Systems & Electronics Lab', 'Building E', 1, 24),
  ('B305', 'B305', 'AI, Graphics & Simulation Lab', 'Building B', 3, 30);

-- Sample laboratory support requests across all statuses and categories
INSERT INTO requests (lab_id, workstation_id, category, priority, status, summary, resolution_note, created_by, assigned_to, created_at, updated_at) VALUES
  ('C204', 'WS-04', 'hardware', 'high', 'open', 'Primary Dell monitor flickers and drops signal during IDE sessions.', NULL, 1, NULL, '2026-12-15T10:15:00.000Z', '2026-12-15T10:15:00.000Z'),
  ('N407', 'RACK-02', 'network', 'high', 'in_progress', 'VLAN 20 switch port 14 drops packets intermittently under Packet Tracer load.', 'Re-crimped patch cable; running sustained throughput check on switch.', 2, 3, '2026-12-16T11:40:00.000Z', '2026-12-16T14:20:00.000Z'),
  ('E102', 'BENCH-05', 'equipment', 'medium', 'open', 'Rigol oscilloscope probe channel 1 fails compensation calibration test.', NULL, 2, NULL, '2026-12-17T08:30:00.000Z', '2026-12-17T08:30:00.000Z'),
  ('B305', 'WS-18', 'software', 'medium', 'resolved', 'CUDA toolkit version mismatch prevents PyTorch lab notebook from running.', 'Updated NVIDIA driver to 560.x and aligned venv with CUDA 12.4 wheel.', 1, 3, '2026-12-14T13:05:00.000Z', '2026-12-14T16:45:00.000Z'),
  ('C204', 'WS-11', 'software', 'low', 'open', 'Node.js LTS binary missing from default student shell PATH variable.', NULL, 1, NULL, '2026-12-18T09:10:00.000Z', '2026-12-18T09:10:00.000Z'),
  ('B305', 'PROJECTOR-A', 'hardware', 'medium', 'in_progress', 'Ceiling HDMI feed shows purple tint when connected to instructor podium.', 'Testing replacement optical HDMI extender before lecture slot.', 2, 3, '2026-12-18T11:00:00.000Z', '2026-12-18T12:30:00.000Z');
