import { useState } from 'react';
import { ROUTES } from '../config/routes';
import type { PlanId } from '../types/impactra';

interface LandingPageProps {
  onOpenJoin: (plan?: PlanId) => void;
  onOpenLogin: () => void;
  isAuthenticated: boolean;
  onOpenDashboard: () => void;
}

const MARQUEE_ITEMS = [
  'Withdrawal is 24/7 daily',
  'Scholarship application',
  'Impactra Rent Relief',
  'Post What You Eat',
  'Food Streak',
  'Certified by the Corporate Affairs Commission',
];

const PROGRAMS = [
  { src: '/images/prog-remote-jobs.webp', alt: 'High paying remote jobs on Impactra' },
  { src: '/images/prog-empowerment-fund.webp', alt: 'Operation ₦500,000 Business Empowerment Fund' },
  { src: '/images/prog-visibility-boost.webp', alt: 'Impactra Visibility Boost' },
  { src: '/images/prog-festifeast.webp', alt: 'Impactra FestiFeast 2026/2027' },
  { src: '/images/prog-cac-certified.webp', alt: 'Impactra is certified by the Corporate Affairs Commission' },
  { src: '/images/prog-money-oclock.webp', alt: "It's Money O'clock" },
];

const FAQS = [
  {
    q: 'How do I join Impactra?',
    a: 'Tap Join Impactra, fill the form, choose Magnate or Tycoon and pay your Verification Pass. Your dashboard opens as soon as the payment is confirmed.',
  },
  {
    q: 'How do I pay?',
    a: 'After the form, a one-time Movantra Pay bank account number is generated on your screen. Transfer the exact amount, upload your payment receipt to unlock the WhatsApp group, and admin approves your balance.',
  },
  {
    q: 'What is the difference between the two plans?',
    a: 'Magnate is ₦9,500 and Tycoon is ₦16,500. Tycoon carries double the food rewards and bigger bonuses.',
  },
  {
    q: 'How does Post What You Eat work?',
    a: 'Open your Job Space, add a photo of your meal and post it. The reward goes straight into your wallet, and the task opens again after its timer.',
  },
  {
    q: 'How do I withdraw?',
    a: 'Open Withdraw in your dashboard, choose your bank, enter your account number and confirm the name. The default minimum is ₦25,000 and admin reviews requests within 24–48 hours.',
  },
];

function ArrowRightIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeMiterlimit="10"
        strokeWidth="1.5"
        d="M14.43 5.93L20.5 12l-6.07 6.07M3.5 12h16.83"
      />
    </svg>
  );
}

export function LandingPage({
  onOpenJoin,
  onOpenLogin,
  isAuthenticated,
  onOpenDashboard,
}: LandingPageProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    { href: ROUTES.sections.earn, label: 'Rewards' },
    { href: ROUTES.sections.plans, label: 'Plans' },
    { href: ROUTES.sections.how, label: 'How it works' },
    { href: ROUTES.sections.programs, label: 'Programs' },
    { href: ROUTES.sections.faq, label: 'FAQ' },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="fixed inset-x-0 top-0 z-50 border-b border-border bg-background/95 backdrop-blur-xl transition-colors duration-200">
        <div className="mx-auto grid h-16 max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 sm:flex sm:h-20 sm:justify-between sm:px-6 lg:px-8">
          <a aria-label="Impactra home" className="min-w-0 shrink-0" href={ROUTES.sections.top}>
            <img
              alt="Impactra"
              className="h-9 w-auto sm:h-11"
              width={374}
              height={91}
              src="/images/logo-header.png"
            />
          </a>

          <nav
            className="hidden items-center gap-8 text-sm font-medium text-muted-foreground lg:flex"
            aria-label="Main navigation"
          >
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="whitespace-nowrap shrink-0 transition-colors hover:text-gold"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={onOpenDashboard}
                className="inline-flex h-9 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-bold gold-sheen text-gold-foreground shadow-gold transition-all duration-300 hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0 active:scale-[0.98]"
              >
                Dashboard
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="hidden h-9 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-bold text-primary transition-all duration-300 hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:inline-flex"
                >
                  Log in
                </button>
                <button
                  type="button"
                  onClick={() => onOpenJoin()}
                  className="inline-flex h-9 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-bold gold-sheen text-gold-foreground shadow-gold transition-all duration-300 hover:-translate-y-0.5 hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:translate-y-0 active:scale-[0.98]"
                >
                  Join Impactra
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-primary transition-all duration-200 hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? (
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M3 7h18M3 12h18M3 17h18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-border bg-background px-4 py-4 shadow-soft lg:hidden">
            <nav className="grid gap-1" aria-label="Mobile navigation">
              {navItems.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl px-4 py-2.5 text-sm font-bold text-primary transition-colors hover:bg-accent"
                >
                  {item.label}
                </a>
              ))}
              {!isAuthenticated && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenLogin();
                  }}
                  className="mt-2 w-full rounded-xl border-2 border-primary bg-white px-4 py-2.5 text-sm font-bold text-primary"
                >
                  Log in
                </button>
              )}
            </nav>
          </div>
        )}
      </header>

      <main id="top" className="relative z-10">
        {/* Hero Section */}
        <section className="mx-auto grid max-w-7xl items-center gap-10 px-4 pb-14 pt-24 sm:px-6 sm:pt-32 lg:grid-cols-[1.05fr_0.95fr] lg:px-8 lg:pb-24">
          <div>
            <span className="eyebrow">Your smartphone is your office</span>
            <h1 className="mt-5 text-[2.7rem] font-black leading-[1.02] text-primary sm:text-6xl lg:text-7xl">
              Eat. Post. <span className="text-flame">Get rewarded.</span>
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Impactra turns everyday moments into income. Post what you eat, keep your food streak and grow with your
              team, then withdraw to your bank any day.
            </p>
            <div className="mt-6 grid max-w-md gap-2">
              <p className="rounded-lg bg-primary px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-white sm:text-sm">
                <span className="text-sun">Magnate plan</span> earns up to{' '}
                <span className="font-black tabular-nums">₦150,000</span> monthly
              </p>
              <p className="rounded-lg bg-primary px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-white sm:text-sm">
                <span className="text-sun">Tycoon plan</span> earns up to{' '}
                <span className="font-black tabular-nums">₦450,000</span> monthly
              </p>
            </div>
            <div className="mt-7 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => (isAuthenticated ? onOpenDashboard() : onOpenJoin())}
                className="inline-flex h-13 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-7 text-sm font-bold gold-sheen text-gold-foreground shadow-gold transition-all duration-300 hover:-translate-y-0.5 hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:translate-y-0 active:scale-[0.98] [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0"
              >
                {isAuthenticated ? 'Open Dashboard' : 'Join Impactra today'}
                <ArrowRightIcon />
              </button>
              {!isAuthenticated && (
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="inline-flex h-13 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-7 text-sm font-bold royal-surface text-navy-foreground shadow-brand transition-all duration-300 hover:-translate-y-0.5 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:translate-y-0 active:scale-[0.98]"
                >
                  Log in
                </button>
              )}
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-md lg:max-w-none">
            <div className="absolute -left-4 -top-4 size-28 rounded-full bg-sun sm:size-36" aria-hidden="true" />
            <div
              className="absolute -bottom-5 -right-3 h-24 w-40 rounded-[2rem] bg-flame sm:h-32 sm:w-56"
              aria-hidden="true"
            />
            <img
              alt="An Impactra member working from her phone"
              width={640}
              height={430}
              className="sticker relative aspect-[4/3] w-full rounded-[2rem] object-cover"
              src="/images/hero-member.webp"
            />
            <p className="absolute -bottom-4 left-4 rounded-xl border-2 border-primary bg-white px-4 py-2 text-xs font-extrabold text-primary shadow-brand">
              Withdrawal is 24/7 daily
            </p>
          </div>
        </section>

        {/* Marquee Strip */}
        <div className="marquee-wrap bg-primary py-3.5" aria-hidden="true">
          <div className="marquee">
            {[0, 1, 2, 3].map((repeat) =>
              MARQUEE_ITEMS.map((item) => (
                <span
                  key={`${repeat}-${item}`}
                  className="flex items-center gap-4 whitespace-nowrap text-sm font-bold uppercase tracking-wide text-white"
                >
                  {item}
                  <span className="size-2 rounded-full bg-sun" />
                </span>
              )),
            )}
          </div>
        </div>

        {/* Earn / Food & Reward System */}
        <section id="earn" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="grid items-center gap-10 lg:grid-cols-[0.8fr_1.2fr]">
            <div className="relative mx-auto w-full max-w-xs lg:max-w-sm">
              <div className="absolute inset-x-6 bottom-0 top-16 rounded-[2.5rem] bg-sun" aria-hidden="true" />
              <img
                alt="A member taking a photo of her meal"
                width={510}
                height={1160}
                loading="lazy"
                className="relative mx-auto h-[26rem] w-auto rounded-[2rem] object-cover object-top"
                src="/images/earn-meal.webp"
              />
            </div>

            <div>
              <div>
                <span className="eyebrow">Impactra food &amp; reward system</span>
                <h2 className="mt-4 text-3xl font-black leading-tight text-primary sm:text-5xl">
                  Your next meal could be <span className="text-flame">more rewarding.</span>
                </h2>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                  Share what you eat, build your food streak and collect your rewards straight into your wallet.
                </p>
              </div>

              <div className="mt-7 grid gap-3 sm:grid-cols-2">
                <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-2xl glass p-4">
                  <span className="grid size-11 place-items-center rounded-xl bg-leaf text-white">
                    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5">
                      <path d="M9 17v-6l-2 2M9 11l2 2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M22 10v5c0 5-2 7-7 7H9c-5 0-7-2-7-7V9c0-5 2-7 7-7h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M22 10h-4c-3 0-4-1-4-4V2l8 8Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-base font-extrabold text-primary">Post What You Eat</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      Snap your meal, post the photo and collect your reward.
                    </p>
                    <p className="mt-1.5 text-xs font-extrabold text-gold tabular-nums">Up to ₦5,000 daily</p>
                  </div>
                </div>

                <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-2xl glass p-4">
                  <span className="grid size-11 place-items-center rounded-xl bg-flame text-white">
                    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5">
                      <path d="M6.09 13.28h3.09v7.2c0 1.68.91 2.02 2.02.76l7.57-8.6c.93-1.05.54-1.92-.87-1.92h-3.09v-7.2c0-1.68-.91-2.02-2.02-.76l-7.57 8.6c-.92 1.06-.53 1.92.87 1.92Z" stroke="currentColor" strokeWidth="1.5" strokeMiterlimit="10" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-base font-extrabold text-primary">Food Streak</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      Check in every day and keep your streak alive.
                    </p>
                    <p className="mt-1.5 text-xs font-extrabold text-gold tabular-nums">Up to ₦500 per streak</p>
                  </div>
                </div>

                <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-2xl glass p-4">
                  <span className="grid size-11 place-items-center rounded-xl bg-primary text-white">
                    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5">
                      <path d="M19.97 10h-16v8c0 3 1 4 4 4h8c3 0 4-1 4-4v-8ZM21.5 7v1c0 1.1-.53 2-2 2h-15c-1.53 0-2-.9-2-2V7c0-1.1.47-2 2-2h15c1.47 0 2 .9 2 2ZM11.64 5H6.12a.936.936 0 0 1 .03-1.3l1.42-1.42a.96.96 0 0 1 1.35 0L11.64 5ZM17.87 5h-5.52l2.72-2.72a.96.96 0 0 1 1.35 0l1.42 1.42c.36.36.37.93.03 1.3Z" stroke="currentColor" strokeWidth="1.5" strokeMiterlimit="10" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M8.94 10v5.14c0 .8.88 1.27 1.55.84l.94-.62a1 1 0 0 1 1.1 0l.89.6a.997.997 0 0 0 1.55-.83V10H8.94Z" stroke="currentColor" strokeWidth="1.5" strokeMiterlimit="10" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-base font-extrabold text-primary">Impact Bonus</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      Added to your wallet the moment you register.
                    </p>
                    <p className="mt-1.5 text-xs font-extrabold text-gold tabular-nums">Up to ₦25,000</p>
                  </div>
                </div>

                <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-2xl glass p-4">
                  <span className="grid size-11 place-items-center rounded-xl bg-sun text-white">
                    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5">
                      <path d="M18 7.16a.605.605 0 0 0-.19 0 2.573 2.573 0 0 1-2.48-2.58c0-1.43 1.15-2.58 2.58-2.58a2.58 2.58 0 0 1 2.58 2.58A2.589 2.589 0 0 1 18 7.16ZM16.97 14.44c1.37.23 2.88-.01 3.94-.72 1.41-.94 1.41-2.48 0-3.42-1.07-.71-2.6-.95-3.97-.71M5.97 7.16c.06-.01.13-.01.19 0a2.573 2.573 0 0 0 2.48-2.58C8.64 3.15 7.49 2 6.06 2a2.58 2.58 0 0 0-2.58 2.58c.01 1.4 1.11 2.53 2.49 2.58ZM7 14.44c-1.37.23-2.88-.01-3.94-.72-1.41-.94-1.41-2.48 0-3.42 1.07-.71 2.6-.95 3.97-.71M12 14.63a.605.605 0 0 0-.19 0 2.573 2.573 0 0 1-2.48-2.58c0-1.43 1.15-2.58 2.58-2.58a2.58 2.58 0 0 1 2.58 2.58c-.01 1.4-1.11 2.54-2.49 2.58ZM9.09 17.78c-1.41.94-1.41 2.48 0 3.42 1.6 1.07 4.22 1.07 5.82 0 1.41-.94 1.41-2.48 0-3.42-1.59-1.06-4.22-1.06-5.82 0Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-base font-extrabold text-primary">Ambassador Bonus</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      Paid when someone you bring to Impactra activates.
                    </p>
                    <p className="mt-1.5 text-xs font-extrabold text-gold tabular-nums">Up to ₦15,000</p>
                  </div>
                </div>

                <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-2xl glass p-4">
                  <span className="grid size-11 place-items-center rounded-xl bg-leaf text-white">
                    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5">
                      <path d="M17 6v10c0 4-1 5-5 5H6c-4 0-5-1-5-5V6c0-4 1-5 5-5h6c4 0 5 1 5 5ZM11 4.5H7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M9 18.1A1.55 1.55 0 1 0 9 15a1.55 1.55 0 0 0 0 3.1Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-base font-extrabold text-primary">Task Indirect</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      Earn each time your team finishes a task.
                    </p>
                    <p className="mt-1.5 text-xs font-extrabold text-gold tabular-nums">Up to ₦30</p>
                  </div>
                </div>

                <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-2xl glass p-4">
                  <span className="grid size-11 place-items-center rounded-xl bg-primary text-white">
                    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5">
                      <path d="m9.02 2.84-5.39 4.2C2.73 7.74 2 9.23 2 10.36v7.41c0 2.32 1.89 4.22 4.21 4.22h11.58c2.32 0 4.21-1.9 4.21-4.21V10.5c0-1.21-.81-2.76-1.8-3.45l-6.18-4.33c-1.4-.98-3.65-.93-5 .12ZM12 17.99v-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-base font-extrabold text-primary">Impactra Rent Relief</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      Rent support for active members.
                    </p>
                    <p className="mt-1.5 text-xs font-extrabold text-gold tabular-nums">
                      Up to ₦500,000 to ₦1,000,000
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Plans Section */}
        <section id="plans" className="scroll-mt-24 bg-white py-16 lg:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="text-center">
              <span className="eyebrow">Choose your plan</span>
              <h2 className="mt-4 text-3xl font-black text-primary sm:text-5xl">
                Two plans. <span className="text-flame">One reward system.</span>
              </h2>
            </div>

            <div className="mt-10 grid gap-8 lg:grid-cols-2">
              {/* Magnate Plan */}
              <article className="h-full rounded-[2rem] border-4 border-leaf bg-background p-5 sm:p-7">
                <h3 className="inline-block rounded-xl border-2 border-flame bg-white px-5 py-2 font-display text-2xl font-black text-flame shadow-[5px_5px_0_0_var(--flame)]">
                  Magnate Plan
                </h3>
                <p className="mt-4 text-sm text-muted-foreground">
                  The starter plan into the Impactra reward system.
                </p>
                <dl className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <div className="rounded-xl bg-leaf px-3 py-2.5 text-white">
                    <dt className="text-[11px] font-medium opacity-90">Verification Pass:</dt>
                    <dd className="font-display text-lg font-black leading-tight tabular-nums sm:text-xl">₦9,500</dd>
                  </div>
                  <div className="rounded-xl bg-leaf px-3 py-2.5 text-white">
                    <dt className="text-[11px] font-medium opacity-90">Ambassador bonus:</dt>
                    <dd className="font-display text-lg font-black leading-tight tabular-nums sm:text-xl">₦8,000</dd>
                  </div>
                  <div className="rounded-xl bg-leaf px-3 py-2.5 text-white">
                    <dt className="text-[11px] font-medium opacity-90">Task Indirect:</dt>
                    <dd className="font-display text-lg font-black leading-tight tabular-nums sm:text-xl">₦20</dd>
                  </div>
                  <div className="rounded-xl bg-leaf px-3 py-2.5 text-white">
                    <dt className="text-[11px] font-medium opacity-90">Impact Bonus:</dt>
                    <dd className="font-display text-lg font-black leading-tight tabular-nums sm:text-xl">₦12,000</dd>
                  </div>
                  <div className="rounded-xl bg-leaf px-3 py-2.5 text-white">
                    <dt className="text-[11px] font-medium opacity-90">Post What You Eat:</dt>
                    <dd className="font-display text-lg font-black leading-tight tabular-nums sm:text-xl">
                      ₦2,500 <span className="text-[10px] font-bold opacity-90">daily</span>
                    </dd>
                  </div>
                  <div className="rounded-xl bg-leaf px-3 py-2.5 text-white">
                    <dt className="text-[11px] font-medium opacity-90">Food Streak:</dt>
                    <dd className="font-display text-lg font-black leading-tight tabular-nums sm:text-xl">
                      ₦250 <span className="text-[10px] font-bold opacity-90">per streak</span>
                    </dd>
                  </div>
                  <div className="col-span-2 rounded-xl bg-leaf px-3 py-3 text-white sm:col-span-3">
                    <dt className="text-[11px] font-medium opacity-90">Impactra Rent Relief: rent support from</dt>
                    <dd className="font-display text-lg font-black tabular-nums sm:text-xl">
                      ₦200,000 to ₦500,000
                    </dd>
                  </div>
                </dl>
                <button
                  type="button"
                  onClick={() => onOpenJoin('magnate')}
                  className="mt-6 inline-flex h-13 w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-7 text-sm font-bold gold-sheen text-gold-foreground shadow-gold transition-all duration-300 hover:-translate-y-0.5 hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:translate-y-0 active:scale-[0.98] [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0"
                >
                  Choose Magnate
                  <ArrowRightIcon />
                </button>
              </article>

              {/* Tycoon Plan */}
              <article className="h-full rounded-[2rem] border-4 border-sun bg-primary/5 p-5 sm:p-7">
                <h3 className="inline-block rounded-xl border-2 border-sun bg-white px-5 py-2 font-display text-2xl font-black text-primary shadow-[5px_5px_0_0_var(--sun)]">
                  Tycoon Plan
                </h3>
                <p className="mt-4 text-sm text-muted-foreground">
                  The bigger plan with double daily rewards.
                </p>
                <dl className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <div className="rounded-xl bg-primary px-3 py-2.5 text-white">
                    <dt className="text-[11px] font-medium opacity-90">Verification Pass:</dt>
                    <dd className="font-display text-lg font-black leading-tight tabular-nums sm:text-xl">₦16,500</dd>
                  </div>
                  <div className="rounded-xl bg-primary px-3 py-2.5 text-white">
                    <dt className="text-[11px] font-medium opacity-90">Ambassador bonus:</dt>
                    <dd className="font-display text-lg font-black leading-tight tabular-nums sm:text-xl">₦15,000</dd>
                  </div>
                  <div className="rounded-xl bg-primary px-3 py-2.5 text-white">
                    <dt className="text-[11px] font-medium opacity-90">Task Indirect:</dt>
                    <dd className="font-display text-lg font-black leading-tight tabular-nums sm:text-xl">₦30</dd>
                  </div>
                  <div className="rounded-xl bg-primary px-3 py-2.5 text-white">
                    <dt className="text-[11px] font-medium opacity-90">Impact Bonus:</dt>
                    <dd className="font-display text-lg font-black leading-tight tabular-nums sm:text-xl">₦25,000</dd>
                  </div>
                  <div className="rounded-xl bg-primary px-3 py-2.5 text-white">
                    <dt className="text-[11px] font-medium opacity-90">Post What You Eat:</dt>
                    <dd className="font-display text-lg font-black leading-tight tabular-nums sm:text-xl">
                      ₦5,000 <span className="text-[10px] font-bold opacity-90">daily</span>
                    </dd>
                  </div>
                  <div className="rounded-xl bg-primary px-3 py-2.5 text-white">
                    <dt className="text-[11px] font-medium opacity-90">Food Streak:</dt>
                    <dd className="font-display text-lg font-black leading-tight tabular-nums sm:text-xl">
                      ₦500 <span className="text-[10px] font-bold opacity-90">per streak</span>
                    </dd>
                  </div>
                  <div className="col-span-2 rounded-xl bg-primary px-3 py-3 text-white sm:col-span-3">
                    <dt className="text-[11px] font-medium opacity-90">Impactra Rent Relief: rent support from</dt>
                    <dd className="font-display text-lg font-black tabular-nums sm:text-xl">
                      ₦500,000 to ₦1,000,000
                    </dd>
                  </div>
                </dl>
                <button
                  type="button"
                  onClick={() => onOpenJoin('tycoon')}
                  className="mt-6 inline-flex h-13 w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-7 text-sm font-bold royal-surface text-navy-foreground shadow-brand transition-all duration-300 hover:-translate-y-0.5 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:translate-y-0 active:scale-[0.98] [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0"
                >
                  Choose Tycoon
                  <ArrowRightIcon />
                </button>
              </article>
            </div>

            <p className="mt-8 text-center text-sm font-bold text-primary">
              Extra benefit: withdrawal is 24/7 daily · scholarship application · support for every member
            </p>
          </div>
        </section>

        {/* How It Works */}
        <section id="how" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div>
            <span className="eyebrow">How it works</span>
            <h2 className="mt-4 text-3xl font-black text-primary sm:text-5xl">
              Four steps. <span className="text-flame">That's all.</span>
            </h2>
          </div>

          <ol className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <li className="h-full rounded-2xl border-2 border-primary bg-white p-5">
              <div className="flex items-center justify-between">
                <span className="grid size-11 place-items-center rounded-xl gold-sheen text-white">
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5">
                    <path d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM3.41 22c0-3.87 3.85-7 8.59-7 .96 0 1.89.13 2.76.37" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M22 18c0 .32-.04.63-.12.93-.09.4-.25.79-.46 1.13A3.97 3.97 0 0 1 18 22a3.92 3.92 0 0 1-2.66-1.03c-.3-.26-.56-.57-.76-.91A3.92 3.92 0 0 1 14 18a3.995 3.995 0 0 1 4-4c1.18 0 2.25.51 2.97 1.33.64.71 1.03 1.65 1.03 2.67ZM19.49 17.98h-2.98M18 16.52v2.99" stroke="currentColor" strokeWidth="1.5" strokeMiterlimit="10" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <span className="font-display text-4xl font-black text-sun">1</span>
              </div>
              <h3 className="mt-4 text-lg font-extrabold text-primary">Fill your details</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                Complete the short form and pick the Magnate or Tycoon plan.
              </p>
            </li>

            <li className="h-full rounded-2xl border-2 border-primary bg-white p-5">
              <div className="flex items-center justify-between">
                <span className="grid size-11 place-items-center rounded-xl gold-sheen text-white">
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5">
                    <path d="M19.3 7.92v5.15c0 3.08-1.76 4.4-4.4 4.4H6.11c-.45 0-.88-.04-1.28-.13-.25-.04-.49-.11-.71-.19-1.5-.56-2.41-1.86-2.41-4.08V7.92c0-3.08 1.76-4.4 4.4-4.4h8.79c2.24 0 3.85.95 4.28 3.12.07.4.12.81.12 1.28Z" stroke="currentColor" strokeWidth="1.5" strokeMiterlimit="10" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M22.301 10.92v5.15c0 3.08-1.76 4.4-4.4 4.4h-8.79c-.74 0-1.41-.1-1.99-.32-1.19-.44-2-1.35-2.29-2.81.4.09.83.13 1.28.13h8.79c2.64 0 4.4-1.32 4.4-4.4V7.92c0-.47-.04-.89-.12-1.28 1.9.4 3.12 1.74 3.12 4.28Z" stroke="currentColor" strokeWidth="1.5" strokeMiterlimit="10" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M10.498 13.14a2.64 2.64 0 1 0 0-5.28 2.64 2.64 0 0 0 0 5.28ZM4.78 8.3v4.4M16.222 8.3v4.4" stroke="currentColor" strokeWidth="1.5" strokeMiterlimit="10" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <span className="font-display text-4xl font-black text-sun">2</span>
              </div>
              <h3 className="mt-4 text-lg font-extrabold text-primary">Pay to the account shown</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                Your one-time Movantra Pay account number appears right away. Transfer the exact amount from any bank app.
              </p>
            </li>

            <li className="h-full rounded-2xl border-2 border-primary bg-white p-5">
              <div className="flex items-center justify-between">
                <span className="grid size-11 place-items-center rounded-xl gold-sheen text-white">
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5">
                    <path d="m8.38 12 2.41 2.42 4.83-4.84" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M10.75 2.45c.69-.59 1.82-.59 2.52 0l1.58 1.36c.3.26.86.47 1.26.47h1.7c1.06 0 1.93.87 1.93 1.93v1.7c0 .39.21.96.47 1.26l1.36 1.58c.59.69.59 1.82 0 2.52l-1.36 1.58c-.26.3-.47.86-.47 1.26v1.7c0 1.06-.87 1.93-1.93 1.93h-1.7c-.39 0-.96.21-1.26.47l-1.58 1.36c-.69.59-1.82.59-2.52 0l-1.58-1.36c-.3-.26-.86-.47-1.26-.47H6.18c-1.06 0-1.93-.87-1.93-1.93V16.1c0-.39-.21-.95-.46-1.25l-1.35-1.59c-.58-.69-.58-1.81 0-2.5l1.35-1.59c.25-.3.46-.86.46-1.25V6.2c0-1.06.87-1.93 1.93-1.93h1.73c.39 0 .96-.21 1.26-.47l1.58-1.35Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <span className="font-display text-4xl font-black text-sun">3</span>
              </div>
              <h3 className="mt-4 text-lg font-extrabold text-primary">Activated automatically</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                No receipt to send. Your dashboard opens as soon as the payment lands.
              </p>
            </li>

            <li className="h-full rounded-2xl border-2 border-primary bg-white p-5">
              <div className="flex items-center justify-between">
                <span className="grid size-11 place-items-center rounded-xl gold-sheen text-white">
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5">
                    <path d="M18.04 13.55c-.42.41-.66 1-.6 1.63.09 1.08 1.08 1.87 2.16 1.87h1.9v1.19c0 2.07-1.69 3.76-3.76 3.76H6.26c-2.07 0-3.76-1.69-3.76-3.76v-6.73c0-2.07 1.69-3.76 3.76-3.76h11.48c2.07 0 3.76 1.69 3.76 3.76v1.44h-2.02c-.56 0-1.07.22-1.44.6Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M2.5 12.41V7.84c0-1.19.73-2.25 1.84-2.67l7.94-3a1.9 1.9 0 0 1 2.57 1.78v3.8M22.559 13.97v2.06c0 .55-.44 1-1 1.02h-1.96c-1.08 0-2.07-.79-2.16-1.87-.06-.63.18-1.22.6-1.63.37-.38.88-.6 1.44-.6h2.08c.56.02 1 .47 1 1.02ZM7 12h7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <span className="font-display text-4xl font-black text-sun">4</span>
              </div>
              <h3 className="mt-4 text-lg font-extrabold text-primary">Do tasks and withdraw</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                Post your meals, keep your streak and withdraw to your bank any day.
              </p>
            </li>
          </ol>
        </section>

        {/* Programs Section */}
        <section id="programs" className="royal-surface scroll-mt-24 py-16 lg:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div>
              <h2 className="text-3xl font-black sm:text-5xl">
                More from <span className="text-sun">Impactra.</span>
              </h2>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-footer-foreground sm:text-base">
                Remote jobs, business support, food packages and help when you need it. All open to members with an
                Impactra profile.
              </p>
            </div>

            <div className="-mx-4 mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-3 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3">
              {PROGRAMS.map((prog) => (
                <img
                  key={prog.src}
                  alt={prog.alt}
                  width={1000}
                  height={1000}
                  loading="lazy"
                  className="aspect-square w-[78%] shrink-0 snap-center rounded-2xl border-2 border-white/30 object-cover sm:w-full"
                  src={prog.src}
                />
              ))}
            </div>
          </div>
        </section>

        {/* FAQ Section */}
        <section id="faq" className="mx-auto max-w-3xl scroll-mt-24 px-4 py-16 sm:px-6 lg:py-24">
          <div className="text-center">
            <span className="eyebrow">Questions</span>
            <h2 className="mt-4 text-3xl font-black text-primary sm:text-5xl">Good to know</h2>
          </div>

          <div className="mt-8 grid gap-3">
            {FAQS.map((item) => (
              <details key={item.q} className="group rounded-2xl border-2 border-primary bg-white px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-extrabold text-primary [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                    className="size-5 shrink-0 transition-transform group-open:rotate-180"
                  >
                    <path
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeMiterlimit="10"
                      strokeWidth="1.5"
                      d="M19.92 8.95l-6.52 6.52c-.77.77-2.03.77-2.8 0L4.08 8.95"
                    />
                  </svg>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Final CTA Banner */}
        <section className="px-4 pb-16 sm:px-6 lg:pb-24">
          <div className="mx-auto max-w-5xl rounded-[2rem] bg-flame px-6 py-12 text-center text-white sm:py-16">
            <p className="text-xs font-extrabold uppercase tracking-[0.3em] text-white/85">Impactra's time</p>
            <h2 className="mt-3 text-4xl font-black sm:text-6xl">
              It's <span className="text-sun">Money</span> O'clock.
            </h2>
            <p className="mx-auto mt-3 max-w-md text-sm text-white/90 sm:text-base">
              Are you ready? Create your account and your payment account number shows straight away.
            </p>
            <button
              type="button"
              onClick={() => (isAuthenticated ? onOpenDashboard() : onOpenJoin())}
              className="mt-7 inline-flex h-13 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-7 text-sm font-bold gold-sheen text-gold-foreground shadow-gold transition-all duration-300 hover:-translate-y-0.5 hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:translate-y-0 active:scale-[0.98] [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0"
            >
              {isAuthenticated ? 'Open Dashboard' : 'Join Impactra today'}
              <ArrowRightIcon />
            </button>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="royal-surface relative z-10 border-t-4 border-sun">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
          <div>
            <img alt="Impactra" className="h-11 w-auto" width={374} height={91} src="/images/logo-footer.png" />
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-footer-foreground">
              Igniting Potential. Transforming lives. Impactra rewards you for posting what you eat, keeping your food
              streak and growing your team.
            </p>
          </div>

          <nav className="grid content-start gap-3 text-sm" aria-label="Footer">
            <p className="text-xs font-bold uppercase tracking-widest text-sun">Explore</p>
            <a href={ROUTES.sections.earn} className="text-footer-foreground hover:text-white">
              Rewards
            </a>
            <a href={ROUTES.sections.plans} className="text-footer-foreground hover:text-white">
              Plans
            </a>
            <a href={ROUTES.sections.programs} className="text-footer-foreground hover:text-white">
              Programs
            </a>
            <a href={ROUTES.sections.faq} className="text-footer-foreground hover:text-white">
              FAQ
            </a>
          </nav>

          <nav className="grid content-start gap-3 text-sm" aria-label="Account">
            <p className="text-xs font-bold uppercase tracking-widest text-sun">Account</p>
            <button
              type="button"
              onClick={() => onOpenJoin()}
              className="w-fit cursor-pointer text-left text-footer-foreground hover:text-white"
            >
              Create account
            </button>
            <button
              type="button"
              onClick={onOpenLogin}
              className="w-fit cursor-pointer text-left text-footer-foreground hover:text-white"
            >
              Log in
            </button>
          </nav>
        </div>
        <p className="border-t border-white/20 px-4 py-5 text-center text-xs text-footer-foreground">
          © 2026 Impactra. All rights reserved.
        </p>
      </footer>
    </div>
  );
}
