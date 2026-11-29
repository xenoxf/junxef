import type { ReactNode } from "react";

interface IconProps {
  size?: number;
  className?: string;
}

/** Thin, round-capped line icons so controls read without a text label. */
function Svg({ size = 24, className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {children}
    </svg>
  );
}

export function MenuIcon(props: IconProps) {
  return <Svg {...props}><path d="M4 7h16M4 12h16M4 17h16" /></Svg>;
}

export function CloseIcon(props: IconProps) {
  return <Svg {...props}><path d="m6 6 12 12M18 6 6 18" /></Svg>;
}

export function AddIcon(props: IconProps) {
  return <Svg {...props}><path d="M12 5v14M5 12h14" /></Svg>;
}

export function SendIcon(props: IconProps) {
  return <Svg {...props}><path d="M12 19V5M6 11l6-6 6 6" /></Svg>;
}

export function LessonIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </Svg>
  );
}

export function PersonIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M4.5 20c.6-3.9 3.7-6 7.5-6s6.9 2.1 7.5 6" />
    </Svg>
  );
}

export function LightModeIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </Svg>
  );
}

export function DarkModeIcon(props: IconProps) {
  return <Svg {...props}><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" /></Svg>;
}

export function PlayIcon(props: IconProps) {
  return <Svg {...props}><path d="M8 5.5v13l10-6.5z" fill="currentColor" stroke="none" /></Svg>;
}

export function PauseIcon(props: IconProps) {
  return <Svg {...props}><path d="M9 5v14M15 5v14" strokeWidth="2.6" /></Svg>;
}

export function SpeedIcon(props: IconProps) {
  return (
    <svg
      width={props.size ?? 24}
      height={props.size ?? 24}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={props.className}
    >
      <path d="M4.2 17a9 9 0 1 1 15.6 0" />
      <path d="m12 14 4.4-4.4" />
      <circle cx="12" cy="14" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function SearchIcon(props: IconProps) {
  return <Svg {...props}><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" /></Svg>;
}

export function ArchiveIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 8h16v11.5a.5.5 0 0 1-.5.5h-15a.5.5 0 0 1-.5-.5V8Z" />
      <path d="M3 4.5h18V8H3zM9.5 12h5" />
    </Svg>
  );
}

export function RestoreIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 8h16v11.5a.5.5 0 0 1-.5.5h-15a.5.5 0 0 1-.5-.5V8Z" />
      <path d="M3 4.5h18V8H3zM12 15.5v-5m-2.4 2.6L12 10.5l2.4 2.6" />
    </Svg>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 7h16M9 7V4.5h6V7M6.5 7l.9 12.5h9.2L17.5 7M10 10.5v6M14 10.5v6" />
    </Svg>
  );
}

export function PencilIcon(props: IconProps) {
  return <Svg {...props}><path d="M4 20h4L19.3 8.7l-4-4L4 16v4Z" /><path d="m14.3 6 4 4" /></Svg>;
}

export function ImageIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <circle cx="8.5" cy="9" r="1.5" />
      <path d="m20.5 16-5-5L6 20" />
    </Svg>
  );
}

export function GlobeIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.7 2.7 3.7 6 3.7 9s-1 6.3-3.7 9c-2.7-2.7-3.7-6-3.7-9S9.3 5.7 12 3Z" />
    </Svg>
  );
}

export function HeadphonesIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <path d="M4 14h3.5v5.5H5.5A1.5 1.5 0 0 1 4 18v-4Zm16 0h-3.5v5.5h2a1.5 1.5 0 0 0 1.5-1.5v-4Z" />
    </Svg>
  );
}

export function VolumeIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4v-5Z" />
      <path d="M16 9.5a3.5 3.5 0 0 1 0 5" />
    </Svg>
  );
}

export function RepeatIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m17 3 3.5 3.5L17 10M3.5 11V9.5a4 4 0 0 1 4-4h13" />
      <path d="m7 21-3.5-3.5L7 14m13.5-1v1.5a4 4 0 0 1-4 4h-13" />
    </Svg>
  );
}

export function SparklesIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m11 3 1.6 4.4L17 9l-4.4 1.6L11 15l-1.6-4.4L5 9l4.4-1.6L11 3Z" />
      <path d="m18.5 15 .8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z" />
    </Svg>
  );
}

export function LogoutIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3M14 8l4 4-4 4M8 12h10" />
    </Svg>
  );
}
