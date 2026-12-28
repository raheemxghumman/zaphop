/** Every icon in the product, from the Phosphor family (MIT). */
import type { Icon as Glyph } from '@phosphor-icons/react';
import { AndroidLogoIcon as AndroidLogo } from '@phosphor-icons/react/dist/csr/AndroidLogo';
import { AppleLogoIcon as AppleLogo } from '@phosphor-icons/react/dist/csr/AppleLogo';
import { ArrowClockwiseIcon as ArrowClockwise } from '@phosphor-icons/react/dist/csr/ArrowClockwise';
import { ArrowLeftIcon as ArrowLeft } from '@phosphor-icons/react/dist/csr/ArrowLeft';
import { ArrowRightIcon as ArrowRight } from '@phosphor-icons/react/dist/csr/ArrowRight';
import { ArrowsLeftRightIcon as ArrowsLeftRight } from '@phosphor-icons/react/dist/csr/ArrowsLeftRight';
import { BellIcon as Bell } from '@phosphor-icons/react/dist/csr/Bell';
import { BrowserIcon as Browser } from '@phosphor-icons/react/dist/csr/Browser';
import { ChartBarIcon as ChartBar } from '@phosphor-icons/react/dist/csr/ChartBar';
import { CaretLeftIcon as CaretLeft } from '@phosphor-icons/react/dist/csr/CaretLeft';
import { CaretRightIcon as CaretRight } from '@phosphor-icons/react/dist/csr/CaretRight';
import { CheckIcon as Check } from '@phosphor-icons/react/dist/csr/Check';
import { ClipboardTextIcon as ClipboardText } from '@phosphor-icons/react/dist/csr/ClipboardText';
import { CopySimpleIcon as CopySimple } from '@phosphor-icons/react/dist/csr/CopySimple';
import { DesktopIcon as Desktop } from '@phosphor-icons/react/dist/csr/Desktop';
import { DeviceMobileIcon as DeviceMobile } from '@phosphor-icons/react/dist/csr/DeviceMobile';
import { DeviceTabletIcon as DeviceTablet } from '@phosphor-icons/react/dist/csr/DeviceTablet';
import { DevicesIcon as Devices } from '@phosphor-icons/react/dist/csr/Devices';
import { DownloadSimpleIcon as DownloadSimple } from '@phosphor-icons/react/dist/csr/DownloadSimple';
import { ExportIcon as Export } from '@phosphor-icons/react/dist/csr/Export';
import { FileIcon as File } from '@phosphor-icons/react/dist/csr/File';
import { FileDocIcon as FileDoc } from '@phosphor-icons/react/dist/csr/FileDoc';
import { FilePdfIcon as FilePdf } from '@phosphor-icons/react/dist/csr/FilePdf';
import { FilePptIcon as FilePpt } from '@phosphor-icons/react/dist/csr/FilePpt';
import { FileTextIcon as FileText } from '@phosphor-icons/react/dist/csr/FileText';
import { FileXlsIcon as FileXls } from '@phosphor-icons/react/dist/csr/FileXls';
import { FileZipIcon as FileZip } from '@phosphor-icons/react/dist/csr/FileZip';
import { FilesIcon as Files } from '@phosphor-icons/react/dist/csr/Files';
import { FilmStripIcon as FilmStrip } from '@phosphor-icons/react/dist/csr/FilmStrip';
import { FolderOpenIcon as FolderOpen } from '@phosphor-icons/react/dist/csr/FolderOpen';
import { GearSixIcon as GearSix } from '@phosphor-icons/react/dist/csr/GearSix';
import { GithubLogoIcon as GithubLogo } from '@phosphor-icons/react/dist/csr/GithubLogo';
import { GlobeHemisphereWestIcon as Globe } from '@phosphor-icons/react/dist/csr/GlobeHemisphereWest';
import { ImageIcon as Image } from '@phosphor-icons/react/dist/csr/Image';
import { KeyIcon as Key } from '@phosphor-icons/react/dist/csr/Key';
import { LaptopIcon as Laptop } from '@phosphor-icons/react/dist/csr/Laptop';
import { LinkSimpleIcon as LinkSimple } from '@phosphor-icons/react/dist/csr/LinkSimple';
import { LinuxLogoIcon as LinuxLogo } from '@phosphor-icons/react/dist/csr/LinuxLogo';
import { LockSimpleIcon as LockSimple } from '@phosphor-icons/react/dist/csr/LockSimple';
import { MagnifyingGlassIcon as MagnifyingGlass } from '@phosphor-icons/react/dist/csr/MagnifyingGlass';
import { MapPinIcon as MapPin } from '@phosphor-icons/react/dist/csr/MapPin';
import { MoonIcon as Moon } from '@phosphor-icons/react/dist/csr/Moon';
import { MusicNotesIcon as MusicNotes } from '@phosphor-icons/react/dist/csr/MusicNotes';
import { PaperPlaneTiltIcon as PaperPlaneTilt } from '@phosphor-icons/react/dist/csr/PaperPlaneTilt';
import { PaperclipIcon as Paperclip } from '@phosphor-icons/react/dist/csr/Paperclip';
import { PlusIcon as Plus } from '@phosphor-icons/react/dist/csr/Plus';
import { QrCodeIcon as QrCode } from '@phosphor-icons/react/dist/csr/QrCode';
import { SunIcon as Sun } from '@phosphor-icons/react/dist/csr/Sun';
import { TextAaIcon as TextAa } from '@phosphor-icons/react/dist/csr/TextAa';
import { TrashIcon as Trash } from '@phosphor-icons/react/dist/csr/Trash';
import { UserCircleIcon as UserCircle } from '@phosphor-icons/react/dist/csr/UserCircle';
import { UsersThreeIcon as UsersThree } from '@phosphor-icons/react/dist/csr/UsersThree';
import { WifiHighIcon as WifiHigh } from '@phosphor-icons/react/dist/csr/WifiHigh';
import { WindowsLogoIcon as WindowsLogo } from '@phosphor-icons/react/dist/csr/WindowsLogo';
import { XIcon as X } from '@phosphor-icons/react/dist/csr/X';

const ICONS = {
  // Devices, by shape
  iphone: DeviceMobile, ipad: DeviceTablet, android: DeviceMobile, windows: Laptop, mac: Laptop, linux: Desktop, browser: Browser,
  // Makers
  apple: AppleLogo, winlogo: WindowsLogo, robot: AndroidLogo, tux: LinuxLogo,
  // Actions and things
  hop: PaperPlaneTilt, copy: CopySimple, paste: ClipboardText, clip: Paperclip, send: ArrowRight, link: LinkSimple, plus: Plus, check: Check,
  close: X, file: File, image: Image, text: TextAa, pin: MapPin, key: Key, download: DownloadSimple, share: Export, gear: GearSix,
  devices: Devices, people: UsersThree, retry: ArrowClockwise, swap: ArrowsLeftRight, trash: Trash, qr: QrCode, lock: LockSimple,
  back: ArrowLeft, files: Files, left: CaretLeft, right: CaretRight, folder: FolderOpen,
  pdf: FilePdf, word: FileDoc, sheet: FileXls, slides: FilePpt, archive: FileZip, note: FileText, video: FilmStrip, audio: MusicNotes,
  wifi: WifiHigh, globe: Globe, bell: Bell, chart: ChartBar, sun: Sun, moon: Moon, user: UserCircle, search: MagnifyingGlass, github: GithubLogo,
} satisfies Record<string, Glyph>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20, weight = 'regular', className = '' }: {
  name: IconName; size?: number; weight?: 'light' | 'regular' | 'bold' | 'fill' | 'duotone'; className?: string;
}) {
  const G = ICONS[name];
  return <G className={`icon ${className}`} size={size} weight={name === 'wifi' && weight === 'duotone' ? 'bold' : weight} aria-hidden="true" />;
}

/** Maker logo that goes with a kind of device. */
export const makerOf = { iphone: 'apple', ipad: 'apple', mac: 'apple', android: 'robot', windows: 'winlogo', linux: 'tux', browser: 'browser' } as const;

/** One Z, two identical halves: the same thing, here and there. */
export function Mark({ size = 32, bare }: { size?: number; bare?: boolean }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      {!bare && <rect width="64" height="64" rx="15" fill="#14161a" />}
      <path className="z1" fill={bare ? 'currentColor' : '#fff'} d="M20.5 11H53L38.4 30.300H20.800L28.6 20.500H20.500Z" />
      <path className="z2" fill="#ff5a1f" d="M43.5 53H11L25.6 33.700H43.200L35.4 43.500H43.500Z" />
    </svg>
  );
}
