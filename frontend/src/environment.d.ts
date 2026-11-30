import type { DesktopAPI, ExportWindowAPI } from '../../desktop/contracts';

declare global {
  interface Window { manhwa?: DesktopAPI; manhwaExport?: ExportWindowAPI }
}
