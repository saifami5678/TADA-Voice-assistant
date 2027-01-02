const P = ({ d, size = 20 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d={d} /></svg>
);
export const Mic = () => <P d="M9 4h6v9H9zM5 11v2l3 4h8l3-4v-2M12 17v4" size={24} />;
export const MicOff = () => <P d="M4 4l16 16M9 9v4h4M15 10V4H9M5 11v2l3 4h7M19 11v2l-.800 1M12 17v4" size={24} />;
export const Square = () => <P d="M7 7h10v10H7z" />;
export const Send = () => <P d="M5 12h13M13 6l6 6-6 6" />;
export const Gear = () => <P d="M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4" />;
export const Cross = () => <P d="M6 6l12 12M18 6L6 18" size={18} />;
export const Ear = () => <P d="M4 10v4h4l5 4V6L8 10zM17 9l2 3-2 3" size={18} />;
export const Pages = () => <P d="M9 9h10v11H9zM15 9V4H5v11h4" size={18} />;
export const Plus = () => <P d="M12 5v14M5 12h14" size={18} />;
export const Menu = () => <P d="M4 7h16M4 12h16M4 17h10" />;
export const Back = () => <P d="M14 6l-6 6 6 6" />;
export const Forward = () => <P d="M10 6l6 6-6 6" />;
export const Reload = () => <P d="M19 12a7 7 0 1 1-2-5l2 2M19 4v5h-5" size={18} />;
export const Hash = () => <P d="M9 4L7 20M17 4l-2 16M4 9h16M4 15h16" size={18} />;
export const Out = () => <P d="M13 5h6v6M19 5l-9 9M10 6H5v13h13v-5" size={18} />;
export const Log = () => <P d="M5 6h14M5 11h14M5 16h8" />;
export const Panel = () => <P d="M4 5h16v14H4zM13 5v14" />;
export const Speak = () => <P d="M5 5h14M5 10h14M5 15h6M15 14v6M18 16v2M21 15v4" />;
export const Write = () => <P d="M4 9v6M8 6v12M12 9v6M16 12h5M16 16h3M16 8h5" />;
export const List = () => <P d="M4 7l1.500 1.500L8 6M4 15l1.500 1.500L8 14M12 7h8M12 15h8" />;
export const Down = () => <P d="M12 4v11M7 11l5 5 5-5M5 20h14" size={18} />;
