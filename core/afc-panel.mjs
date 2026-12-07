// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Whether a UI shows its stock AFC panel. A plugin that gives Klipper an AFC object only for the
// print screen (Spools and Tools) sets `hide_afc_panel` on it; a real AFC never sends that field.

export function showsAfcPanel (afcStatus) {
  return afcStatus != null && afcStatus.hide_afc_panel !== true
}
