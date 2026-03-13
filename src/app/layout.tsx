import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '네 주제를 알라! 포텐셜 계산기',
  description: '로스트아크 실전 전투 포텐셜 및 유효 지표를 계산해주는 스펙 계산기입니다.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className="dark">
      <body className="bg-slate-950 text-slate-200 min-h-screen font-sans antialiased selection:bg-purple-500/30">
        <div className="relative flex min-h-screen flex-col">
          {/* Background Decorative Elements */}
          <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
            <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-purple-900/20 blur-[120px]" />
            <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] rounded-full bg-blue-900/20 blur-[120px]" />
          </div>
          
          <main className="flex-1 relative z-10 w-full mx-auto px-4 py-8 md:py-12 max-w-[1600px]">
            {children}
          </main>
          
          <footer className="relative z-10 py-6 text-center text-sm text-slate-500 border-t border-slate-800/50 bg-slate-950/50 backdrop-blur-md">
            니주알 계산기 - Inven Source Translation & Implementation
          </footer>
        </div>
      </body>
    </html>
  );
}
