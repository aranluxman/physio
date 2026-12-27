'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChartIcon, ChatIcon, LogoMark, StrengthIcon, TodayIcon } from './icons';
import { Avatar } from './Avatar';
import { useAuth } from '@/hooks/useAuth';
import { displayName } from '@/lib/user';

const LINKS = [
  { href: '/', label: 'Today', Icon: TodayIcon },
  { href: '/workouts/', label: 'Workouts', Icon: StrengthIcon },
  { href: '/history/', label: 'History', Icon: ChartIcon },
  { href: '/coach/', label: 'Coach', Icon: ChatIcon },
];

const normalise = (p: string) => (p.endsWith('/') ? p : `${p}/`);

export function NavBar() {
  const pathname = normalise(usePathname());
  const { user } = useAuth();

  return (
    <>
      <header className="glass-top top-0 z-30 pt-[env(safe-area-inset-top,0px)]">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
          <Link
            href="/"
            className="focus-ring flex items-center gap-2.5 rounded-lg"
            aria-label="My First Physio, go to today"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-accent text-accent-fg">
              <LogoMark className="h-[18px] w-[18px]" />
            </span>
            <span className="text-[16px] font-semibold tracking-[-0.01em] text-ink">My First Physio</span>
          </Link>

          <nav aria-label="Main" className="hidden sm:block">
            <ul className="flex items-center gap-1">
              {LINKS.map(({ href, label }) => {
                const active = pathname === href;
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={active ? 'page' : undefined}
                      className={`focus-ring flex h-10 items-center rounded-full px-4 text-[15px] font-medium transition duration-100 active:scale-[0.97] ${
                        active ? 'bg-accent-soft text-accent-soft-fg' : 'text-muted hover:text-ink'
                      }`}
                    >
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <Link
            href="/profile/"
            aria-label="Settings and sign out"
            aria-current={pathname === '/profile/' ? 'page' : undefined}
            className="focus-ring -mr-1.5 flex h-11 w-11 items-center justify-center rounded-full transition active:scale-95"
          >
            <Avatar name={displayName(user)} seed={user?.id} size="sm" />
          </Link>
        </div>
      </header>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:hidden"
      >
        <ul className="glass mx-auto flex max-w-md rounded-[26px] p-1.5">
          {LINKS.map(({ href, label, Icon }) => {
            const active = pathname === href;
            return (
              <li key={href} className="flex-1">
                <Link
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={`focus-ring flex h-[52px] flex-col items-center justify-center gap-0.5 rounded-[20px] text-[11px] font-semibold tracking-[0.01em] transition duration-100 active:scale-95 ${
                    active ? 'bg-accent/[0.13] text-accent' : 'text-muted'
                  }`}
                >
                  <Icon className="h-[22px] w-[22px]" />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
