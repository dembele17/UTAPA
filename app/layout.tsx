import type { Metadata, Viewport } from 'next';
import './styles.css';

export const metadata: Metadata = {
  title:'ウタパ！ | カラオケパーティーゲーム',
  description:'歌って、競って、盛り上がれ。スマホ1台で遊べるカラオケパーティーゲーム。',
  manifest:'/manifest.webmanifest',
  other:{'utapa-build':process.env.NEXT_PUBLIC_CACHE_VERSION ?? ''},
  icons:{icon:'/icon-192.png',apple:'/icon-192.png'},
  appleWebApp:{capable:true,statusBarStyle:'black-translucent'},
};
export const viewport: Viewport = {themeColor:'#10101b',width:'device-width',initialScale:1};

export default function Layout({children}: Readonly<{children:React.ReactNode}>) {
  return <html lang="ja"><body>{children}</body></html>;
}
