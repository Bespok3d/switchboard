// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Snapmaker's Moonraker names a G-code file's weight per tool `filament_weight`; mainline Moonraker
// names it `filament_weights`, and that is the only one Fluidd's and Mainsail's AFC print screens
// read. Without it the print screen lists no tool to map: Fluidd shows an AFC dialog with only
// AUTO-MAP, and Mainsail opens its plain print dialog. Seen on the bench printer.

export function withFilamentWeights (fileMetadata) {
  const hasMainlineWeights = Array.isArray(fileMetadata.filament_weights)
  const hasSnapmakerWeights = Array.isArray(fileMetadata.filament_weight)
  if (hasMainlineWeights || !hasSnapmakerWeights) return fileMetadata
  return { ...fileMetadata, filament_weights: fileMetadata.filament_weight }
}
