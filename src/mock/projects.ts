import type { Camera, Me, Project, ShootDay } from "@/types/api";

export const me: Me = {
  uuid: "u-01",
  username: "dit.sam",
  display_name: "Sam Rivera",
  role: "assistant",
  workstation: "DIT-CART-01",
};

export const projects: Project[] = [
  {
    uuid: "p-001",
    code: "WAH-2026-014",
    name: "Northern Lights",
    client: "Atlas Films",
    status: "active",
    root_path: "Projects/WAH-2026-014",
    default_fps: "23.976",
    required_copies: 2,
    destination_template: "Footage/D{day:02}/{camera}/{roll}",
    counts: { rolls: 18, clips: 642, open_issues: 2, secured_pct: 89 },
  },
  {
    uuid: "p-002",
    code: "WAH-2026-011",
    name: "Salt & Iron",
    client: "Harbour Pictures",
    status: "active",
    root_path: "Projects/WAH-2026-011",
    default_fps: "25",
    required_copies: 2,
    destination_template: "Footage/D{day:02}/{camera}/{roll}",
    counts: { rolls: 41, clips: 1873, open_issues: 0, secured_pct: 100 },
  },
  {
    uuid: "p-003",
    code: "WAH-2026-016",
    name: "Kestrel — Commercial",
    client: "Kestrel Outdoor",
    status: "active",
    root_path: "Projects/WAH-2026-016",
    default_fps: "24",
    required_copies: 3,
    destination_template: "Footage/D{day:02}/{camera}/{roll}",
    counts: { rolls: 4, clips: 96, open_issues: 1, secured_pct: 62 },
  },
  {
    uuid: "p-004",
    code: "WAH-2025-087",
    name: "The Long Quiet",
    client: "Independent",
    status: "archived",
    root_path: "Projects/WAH-2025-087",
    default_fps: "23.976",
    required_copies: 2,
    destination_template: "Footage/D{day:02}/{camera}/{roll}",
    counts: { rolls: 112, clips: 5210, open_issues: 0, secured_pct: 100 },
  },
];

export const shootDays: ShootDay[] = [
  { uuid: "d-1", day_number: 1, date: "2026-12-01" },
  { uuid: "d-2", day_number: 2, date: "2026-12-02" },
  { uuid: "d-3", day_number: 3, date: "2026-12-03" },
];

export const cameras: Camera[] = [
  { uuid: "c-a", label: "A", model: "RED V-RAPTOR [X]" },
  { uuid: "c-b", label: "B", model: "Sony BURANO" },
  { uuid: "c-c", label: "C", model: "Blackmagic PYXIS 6K" },
];
