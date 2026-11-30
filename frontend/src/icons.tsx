const paths = {
  save: ['M5 3h12l4 4v14H3V3z','M7 3v6h10V3','M7 21v-8h10v8'],
  'save-as': ['M3 3h14l4 4v4','M7 3v6h10V3','M3 3v18h8','M15 17h6m-3-3v6'],
  undo: ['M9 4 4 9l5 5','M4 9h10a6 6 0 0 1 0 12'],
  redo: ['m15 4 5 5-5 5','M20 9H10a6 6 0 0 0 0 12'],
  folder: ['M3 7V4h6l2 3h10v13H3z'],
  plus: ['M12 5v14M5 12h14'],
  help: ['M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3','M12 17v.1','M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0'],
  refresh: ['M20 8a8 8 0 1 0 0 8','M20 3v5h-5'],
  edit: ['m16 3 5 5-12 12-6 1 1-6z','m14 5 5 5'],
  copy: ['M8 8h13v13H8z','M16 8V3H3v13h5'],
  trash: ['M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15','M10 10v7m4-7v7'],
  left: ['m15 5-7 7 7 7'], right: ['m9 5 7 7-7 7'],
  crop: ['M6 3v15h15M3 6h15v15'],
  play: ['m8 4 12 8-12 8z'], pause: ['M7 4v16M17 4v16'],
  close: ['m5 5 14 14M19 5 5 19'],
  image: ['M3 3h18v18H3z','m3 17 6-6 4 4 3-3 5 5','M16 7h.1'],
  download: ['M12 3v12m-5-5 5 5 5-5','M4 16v5h16v-5'],
  settings: ['M4 6h16M4 12h16M4 18h16','M8 3v6m8 0v6m-6 0v6'],
  check: ['m5 12 4 4L19 6'],
  reverse: ['m7 3-4 4 4 4M3 7h18','m17 21 4-4-4-4M21 17H3'],
  sort: ['M8 3v18m-4-4 4 4 4-4','M14 5h7m-7 6h5m-5 6h3'],
  select: ['M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6','m8 12 3 3 5-6'],
  audio: ['M4 9v6M8 5v14M12 3v18M16 7v10M20 10v4'],
};
export type IconName = keyof typeof paths;
export function Icon({name}: {name: IconName}) {
  return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name].map((d,i) => <path key={i} d={d} />)}</svg>;
}
export const buttonIcons: Record<string, IconName> = {
  Save: 'save', 'Save as': 'save-as', Undo: 'undo', Redo: 'redo', Export: 'download',
  'New project': 'plus', 'Open project': 'folder', 'Open another project': 'folder', Help: 'help',
  'Rename project': 'edit', 'Reload project': 'refresh', 'Import images': 'image',
  Earlier: 'left', Later: 'right', Duplicate: 'copy', Remove: 'trash',
  'Previous panel': 'left', 'Next panel': 'right', 'Crop image': 'crop', 'Reset crop': 'refresh',
  Play: 'play', Pause: 'pause', 'Reverse all': 'reverse', 'Original filename order': 'sort',
  'Select all': 'select', 'Select current only': 'select', Inspector: 'settings', Close: 'close',
  'Apply duration': 'check', 'Apply timing': 'check', 'Reset changes': 'refresh',
  'Play in video app': 'play', 'Open output folder': 'folder', 'Transcript & audio': 'audio',
};
