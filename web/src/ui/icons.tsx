const P = ({ d, size = 22 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg>
);
export const Mic = () => <P d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3ZM5 11a7 7 0 0 0 14 0M12 18v3" />;
export const MicOff = () => <P d="M4 4l16 16M9 9v2a3 3 0 0 0 4.6 2.5M15 10V6a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 11 5.7M19 11c0 1-.2 2-.6 2.800M12 18v3" />;
export const Square = () => <P d="M7 7h10v10H7z" />;
export const Send = () => <P d="M5 12h13M12 5l7 7-7 7" />;
export const Gear = () => <P d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5" />;
export const Cross = () => <P d="M6 6l12 12M18 6L6 18" size={18} />;
export const Ear = () => <P d="M4 10v4h4l5 4V6L8 10H4ZM17 9a4 4 0 0 1 0 6" size={18} />;
export const Pages = () => <P d="M9 9h10v11H9zM15 9V4H5v11h4" size={18} />;
