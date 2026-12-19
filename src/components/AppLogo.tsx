export function AppLogo({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M64 8C105.6 8 120 22.4 120 64C120 105.6 105.6 120 64 120C22.4 120 8 105.6 8 64C8 22.4 22.4 8 64 8Z"
        fill="#231D1F"
      />
      <path
        d="M27.5 85V45.5H38.5V51.4C41.2 47.1 45.8 44.3 51.6 44.3C57.6 44.3 62.1 47.2 64.4 52.1C67.5 47.2 72.5 44.3 78.8 44.3C88.2 44.3 94.5 50.8 94.5 61.5V85H82.8V63.4C82.8 57.2 79.6 53.7 74.6 53.7C69.4 53.7 66.2 57.5 66.2 63.8V85H54.8V63.4C54.8 57.2 51.6 53.7 46.6 53.7C41.5 53.7 38.5 57.5 38.5 63.8V85H27.5Z"
        fill="#FFFFFF"
      />
      <circle cx="104.5" cy="79.5" r="7.2" fill="#FFFFFF" />
    </svg>
  );
}
