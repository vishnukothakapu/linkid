import { Navbar } from "@/app/components/Navbar";
import { ScrollReveal } from "@/app/components/ScrollReveal";
import { Button } from "@/components/ui/button";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import Link from "next/link";
import OnboardingTour from "@/app/components/OnboardingTour";
import TourHelpButton from "@/app/components/TourHelpButton";
import { PLATFORMS } from '@/lib/constants';

import {
  Link2,
  Route,
  Zap,
  Wand2,
  User,
  UserPlus,
  Share2,
  BarChart3,
  Globe,
  Moon,
  Shield,
  CheckCircle2,
  ArrowUpRight,
  Github,
  Linkedin,
  Code2,
  Download,
} from "lucide-react";
import React from "react";
import PlatformShowcase from "@/components/PlatformShowcase";
import prisma from "@/lib/prisma";
import { SectionHeader } from "@/components/SectionHeader";
const stats = [
  { value: "10+", label: "Platforms Supported" },
  { value: "Unlimited", label: "Custom Links" },
  { value: "1 min", label: "Setup Time" },
  { value: "Free", label: "For Everyone" },
];

export default async function Home() {
  const session = await getServerSession(authOptions);
  if (session) redirect("/dashboard");

  const demoWorkspace = await prisma.workspace.findUnique({
    where: { username: "vishnu" },
    include: {
      members: {
        where: { role: "OWNER" },
        include: { user: { select: { image: true } } },
        take: 1,
      },
    },
  });
  const demoImage = demoWorkspace?.members[0]?.user?.image || "https://avatars.githubusercontent.com/vishnukothakapu";

  // Split into two arrays if you want an asynchronous double-row marquee feel,
  // or keep it in one loop. Here all features are passed cleanly into the marquee track rows.
  const featuresList = [
    {
      icon: <Link2 className="h-5 w-5" />,
      title: "Resume-friendly links",
      desc: "Short, readable URLs that look clean and professional on resumes and portfolios.",
    },
    {
      icon: <Route className="h-5 w-5" />,
      title: "Platform routing",
      desc: "Predictable links like /github, /linkedin, /leetcode for every professional platform.",
    },
    {
      icon: <Zap className="h-5 w-5" />,
      title: "One-time setup",
      desc: "Add links once. Share everywhere. Update anytime without breaking existing links.",
    },
    {
      icon: <Wand2 className="h-5 w-5" />,
      title: "Auto platform detection",
      desc: "Paste any URL and LinkID automatically detects the platform and formats it correctly.",
    },
    {
      icon: <User className="h-5 w-5" />,
      title: "Public profile page",
      desc: "Shareable profile at linkid.qzz.io/username showcasing all your professional links.",
    },
    {
      icon: <BarChart3 className="h-5 w-5" />,
      title: "Real-time dashboard",
      desc: "Add, edit, and delete links instantly with a responsive, intuitive interface.",
    },
    {
      icon: <Globe className="h-5 w-5" />,
      title: "Multi-platform support",
      desc: "GitHub, LinkedIn, LeetCode, YouTube, Twitter, and 10+ other platforms supported.",
    },
    {
      icon: <Moon className="h-5 w-5" />,
      title: "Dark mode ready",
      desc: "Full system theme support with light and dark modes for comfortable viewing.",
    },
    {
      icon: <Shield className="h-5 w-5" />,
      title: "Secure & private",
      desc: "OAuth authentication with Google & GitHub. Your data stays secure and private.",
    },
  ];

  return (
    <>
      <Navbar />
      <OnboardingTour />
      <TourHelpButton />
      <main className="overflow-hidden">
        {/* Hero Section */}
        <section
          id="hero"
          className="relative flex min-h-screen items-center border-b border-violet-200/60 px-4 pb-16 pt-32 sm:px-6 lg:px-8 dark:border-white/10"
        >
          {" "}
          <div className="absolute inset-0 -z-20 bg-[linear-gradient(to_right,rgba(124,58,237,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(99,102,241,0.08)_1px,transparent_1px)] bg-[size:28px_28px] [mask-image:linear-gradient(to_bottom,black,transparent_88%)] dark:bg-[linear-gradient(to_right,rgba(255,255,255,0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.04)_1px,transparent_1px)]" />
          <div className="absolute inset-x-0 top-0 -z-10 h-96 bg-gradient-to-b from-violet-200/70 via-indigo-100/40 to-transparent blur-2xl dark:from-violet-700/20 dark:via-indigo-700/10" />
          <div className="mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-12 lg:grid-cols-[1.06fr_0.94fr]">
            <div className="mx-auto max-w-3xl text-center lg:mx-0 lg:text-left">
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-violet-200/70 bg-white/70 px-4 py-2 text-sm font-medium text-violet-700 shadow-sm backdrop-blur-xl dark:border-violet-400/20 dark:bg-white/5 dark:text-violet-200">
                <SparkDot />
                Professional link management
              </div>

              <h1 className="text-4xl font-black leading-[1.15] tracking-tighter text-zinc-950 dark:text-white sm:text-5xl lg:text-[4rem] xl:text-[4.2rem]">
                One identity for every<br />professional link.
              </h1>

              <p className="mx-auto mt-6 max-w-2xl text-base leading-7 text-zinc-600 dark:text-zinc-300 sm:text-lg lg:mx-0">
                Stop pasting long URLs everywhere. Share clean, predictable
                links for GitHub, LinkedIn, portfolios, resumes, and more.
              </p>

              <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row lg:items-start">
                <Button
                  size="lg"
                  asChild
                  className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-7 py-6 text-base font-semibold text-white shadow-lg shadow-violet-500/25 transition-all duration-300 hover:-translate-y-0.5 hover:from-violet-500 hover:to-indigo-500 hover:shadow-xl hover:shadow-violet-500/30 sm:w-auto"
                >
                  <Link href="/login">Create your LinkID</Link>
                </Button>

                <Button
                  size="lg"
                  variant="outline"
                  asChild
                  className="w-full rounded-xl border-violet-200/70 bg-white/60 px-7 py-6 text-base font-semibold shadow-sm backdrop-blur transition-all duration-300 hover:-translate-y-0.5 hover:border-violet-300 hover:bg-white/90 hover:shadow-lg dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10 sm:w-auto"
                >
                  <a href="#demo">View Demo</a>
                </Button>
              </div>

              <div className="mt-8 flex flex-col items-center gap-3 text-sm text-zinc-600 dark:text-zinc-300 sm:flex-row sm:justify-center lg:justify-start">
                <ProofItem>OAuth-ready</ProofItem>
                <ProofItem>Dark mode</ProofItem>
                <ProofItem>Resume-friendly URLs</ProofItem>
              </div>
            </div>

            <div className="relative mx-auto w-full max-w-xl">
              <div className="absolute inset-x-8 -top-6 -z-10 h-32 bg-gradient-to-r from-violet-500/25 via-indigo-500/20 to-blue-500/20 blur-3xl" />
              <div className="rounded-3xl border border-violet-200/60 bg-white/40 p-3 shadow-2xl shadow-violet-500/15 ring-1 ring-violet-300/30 backdrop-blur-2xl dark:border-white/10 dark:bg-zinc-950/70 dark:shadow-black/30 dark:ring-0">
                <div className="rounded-2xl border border-violet-200/70 bg-gradient-to-br from-white/80 to-violet-50/60 p-5 shadow-inner shadow-violet-100/50 dark:border-white/10 dark:from-zinc-900 dark:to-indigo-950/30 dark:shadow-none sm:p-6">
                  <div className="flex items-center justify-between gap-4 border-b border-violet-100 pb-4 dark:border-white/10">
                    <div>
                      <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                        linkid.qzz.io/vishnu
                      </p>
                      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                        Public profile preview
                      </p>
                    </div>
                    <div className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-200">
                      Live
                    </div>
                  </div>

                  <div className="mt-5 space-y-3">
                    <PreviewLink
                      icon={<Github className="h-4 w-4" />}
                      label="GitHub"
                      path="/github"
                    />
                    <PreviewLink
                      icon={<Linkedin className="h-4 w-4" />}
                      label="LinkedIn"
                      path="/linkedin"
                    />
                    <PreviewLink
                      icon={<Code2 className="h-4 w-4" />}
                      label="LeetCode"
                      path="/leetcode"
                    />
                  </div>

                  <div className="mt-5 rounded-2xl border border-violet-200/60 bg-white/60 p-4 shadow-sm shadow-violet-100/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-sm font-medium text-zinc-700 dark:text-zinc-200">
                        Share one clean identity
                      </span>
                      <ArrowUpRight className="h-4 w-4 text-violet-600 dark:text-violet-300" />
                    </div>
                    <p className="mt-2 font-mono text-sm wrap-anywhere text-zinc-500 dark:text-zinc-400">
                      linkid.qzz.io/username/github
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <PlatformShowcase />

        {/* Stats Section */}
        <section className="relative px-4 py-14 sm:px-6 lg:px-8">
          <div className="mx-auto grid max-w-7xl grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {stats.map((stat, i) => (
              <ScrollReveal key={stat.label} delay={i * 100}>
                <StatCard value={stat.value} label={stat.label} />
              </ScrollReveal>
            ))}
          </div>
        </section>

        {/* Features Section (Marquee Implemented Here) */}
        {/* Features Section */}
        <section
          className="relative scroll-mt-28 overflow-hidden py-16 md:py-24"
          id="features"
        >
          <SectionWash />
          <div className="px-4 sm:px-6 lg:px-8">
            <ScrollReveal>
              <SectionHeader
                eyebrow="Features"
                title="Why developers love LinkID"
                desc="Built for developers, job seekers, and professionals who value clean, predictable links."
              />
            </ScrollReveal>
          </div>

          {/* Marquee Container Outer Wrapper */}
          <div className="relative mt-16 flex flex-col gap-6 overflow-hidden [mask-image:linear-gradient(to_right,transparent,transparent_5%,black_20%,black_80%,transparent_95%,transparent)]">
            {/* Row 1: Moving Track (Inlined keyframes) */}
            <div className="marquee flex w-max gap-5">
              {/* Original List */}
              {featuresList.map((feat, index) => (
                <div key={`r1-${index}`} className="w-[350px] shrink-0">
                  <FeatureCard
                    icon={feat.icon}
                    title={feat.title}
                    desc={feat.desc}
                  />
                </div>
              ))}
              {/* Duplicated List */}
              {featuresList.map((feat, index) => (
                <div key={`r1-dup-${index}`} className="w-[350px] shrink-0">
                  <FeatureCard
                    icon={feat.icon}
                    title={feat.title}
                    desc={feat.desc}
                  />
                </div>
              ))}
            </div>

            {/* Row 2: Reverse Moving Track (Inlined keyframes) */}
            <div className="marquee-reverse flex w-max gap-5">
              {/* Original List */}
              {[...featuresList].reverse().map((feat, index) => (
                <div key={`r2-${index}`} className="w-[350px] shrink-0">
                  <FeatureCard
                    icon={feat.icon}
                    title={feat.title}
                    desc={feat.desc}
                  />
                </div>
              ))}
              {/* Duplicated List */}
              {[...featuresList].reverse().map((feat, index) => (
                <div key={`r2-dup-${index}`} className="w-[350px] shrink-0">
                  <FeatureCard
                    icon={feat.icon}
                    title={feat.title}
                    desc={feat.desc}
                  />
                </div>
              ))}
            </div>
          </div>
        </section>
        {/* How It Works Section */}
        <section
          id="how-it-works"
          className="relative scroll-mt-28 px-4 py-16 sm:px-6 md:py-24 lg:px-8"
        >
          <SectionWash />

          <div className="mx-auto max-w-7xl">
            <SectionHeader
              eyebrow="How It Works"
              title="Create your professional identity in 3 simple steps"
              desc="LinkID helps you claim one clean identity, connect your professional profiles, and share everything through one memorable link."
            />

            <div className="relative mt-14 grid gap-6 md:grid-cols-3">
              <HowItWorksCard
                step="Step 1"
                icon={<UserPlus className="h-6 w-6" />}
                title="Claim Your Username"
                desc="Choose a unique and memorable LinkID username that represents your professional identity."
              />

              <HowItWorksCard
                step="Step 2"
                icon={<Link2 className="h-6 w-6" />}
                title="Connect Your Profiles"
                desc="Add GitHub, LinkedIn, LeetCode, portfolio websites, resumes, and other important professional links."
              />

              <HowItWorksCard
                step="Step 3"
                icon={<Share2 className="h-6 w-6" />}
                title="Share One Clean Link"
                desc="Use your LinkID URL everywhere — resumes, portfolios, applications, social profiles, and networking platforms."
              />
            </div>
          </div>
        </section>
        {/* Demo Section */}
        <section className="relative px-4 py-16 sm:px-6 md:py-24 lg:px-8" id="demo">
          <ScrollReveal>
            <div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-[0.86fr_1.14fr]">
              <SectionHeader
                align="left"
                eyebrow="Demo"
                title="Clean links. Everywhere."
                desc="One username gives you predictable links for every platform your audience already knows."
              />

              <div className="rounded-3xl border border-white/70 bg-white/70 p-3 shadow-xl shadow-violet-950/10 backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.04] dark:shadow-black/20">
                <div className="space-y-3 rounded-2xl border border-violet-100/80 bg-white/80 p-4 dark:border-white/10 dark:bg-zinc-950/70 sm:p-5">
                  <DemoRow
                    icon={<Github className="h-5 w-5" />}
                    label="GitHub"
                    url="linkid.qzz.io/vishnu/github"
                    href="https://github.com/vishnukothakapu"
                  />
                  <DemoRow
                    icon={<Linkedin className="h-5 w-5" />}
                    label="LinkedIn"
                    url="linkid.qzz.io/vishnu/linkedin"
                    href="https://www.linkedin.com/in/kothakapuvishnukiran/"
                  />
                  <DemoRow
                    icon={<Code2 className="h-5 w-5" />}
                    label="LeetCode"
                    url="linkid.qzz.io/vishnu/leetcode"
                    href="https://leetcode.com"
                  />
                </div>
              </div>
            </div>
          </ScrollReveal>
        </section>

        {/* Chrome Extension Section */}
        <section className="relative px-4 py-16 sm:px-6 md:py-24 lg:px-8" id="extension">
          <SectionWash />
          <ScrollReveal>
            <div className="mx-auto max-w-7xl">
              <div className="overflow-hidden rounded-3xl border border-violet-200/60 bg-white/40 shadow-xl shadow-violet-500/10 backdrop-blur-2xl dark:border-white/10 dark:bg-white/[0.02] dark:shadow-black/20">
                <div className="grid lg:grid-cols-2">
                  <div className="p-10 sm:p-14 lg:p-16">
                    <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-violet-200/70 bg-white/70 px-4 py-2 text-sm font-medium text-violet-700 shadow-sm backdrop-blur-xl dark:border-violet-400/20 dark:bg-white/5 dark:text-violet-200">
                      <SparkDot />
                      New Feature
                    </div>
                    <h2 className="text-3xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-4xl">
                      The LinkID Chrome Extension
                    </h2>
                    <p className="mt-6 text-lg leading-8 text-zinc-600 dark:text-zinc-300">
                      Tired of strict Applicant Tracking Systems rejecting shortened URLs? Our new Chrome Extension automatically fetches your <strong>original</strong> links and auto-fills them into job applications with one click.
                    </p>
                    <div className="mt-8 space-y-4">
                      <div className="rounded-2xl border border-violet-100/80 bg-white/50 p-5 dark:border-white/10 dark:bg-white/[0.02]">
                        <h3 className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-white">
                          <Download className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                          How to install manually
                        </h3>
                        <ol className="mt-4 space-y-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                          <li className="flex gap-3">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-100 text-xs font-medium text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">1</span>
                            <span>Download the <a href="https://github.com/vishnukothakapu/linkid-extension" target="_blank" className="font-semibold text-violet-600 hover:underline dark:text-violet-400">Extension folder</a> from our GitHub.</span>
                          </li>
                          <li className="flex gap-3">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-100 text-xs font-medium text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">2</span>
                            <span>Open Chrome and navigate to <code className="rounded bg-black/5 px-1.5 py-0.5 font-mono text-[11px] text-zinc-800 dark:bg-white/10 dark:text-zinc-200">chrome://extensions</code></span>
                          </li>
                          <li className="flex gap-3">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-100 text-xs font-medium text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">3</span>
                            <span>Enable <strong>Developer mode</strong> (top right), click <strong>Load unpacked</strong>, and select the downloaded folder.</span>
                          </li>
                        </ol>
                      </div>
                    </div>
                  </div>

                  {/* Decorative right side */}
                  <div className="relative flex min-h-[300px] items-center justify-center border-t border-violet-200/60 bg-violet-50/30 p-8 dark:border-white/10 dark:bg-white/[0.02] lg:min-h-full lg:border-l lg:border-t-0">
                    <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(124,58,237,0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgba(124,58,237,0.05)_1px,transparent_1px)] bg-[size:24px_24px] dark:bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)]" />

                    <div className="relative w-full max-w-sm rounded-2xl border border-violet-200/60 bg-white/80 p-8 shadow-xl shadow-violet-500/10 backdrop-blur-xl dark:border-white/10 dark:bg-zinc-950/80 dark:shadow-black/30">
                      <div className="mb-8 flex items-center justify-center gap-4">
                        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-violet-100 to-indigo-100 p-1 shadow-inner dark:from-violet-900/40 dark:to-indigo-900/40">
                          <img src={demoImage} alt="Vishnu" className="h-full w-full rounded-full border-2 border-white object-cover dark:border-zinc-800" />
                        </div>
                        <div className="text-left">
                          <div className="text-lg font-bold text-zinc-900 dark:text-white">@vishnu</div>
                          <div className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)] dark:bg-emerald-400 dark:shadow-[0_0_8px_rgba(52,211,153,0.5)]"></span> Connected
                          </div>
                        </div>
                      </div>
                      <button className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 py-4 font-semibold text-white shadow-lg shadow-violet-500/25 transition-all duration-300 hover:scale-[1.02] hover:shadow-xl hover:shadow-violet-500/30">
                        <Wand2 className="mb-1 mr-2 inline-block h-5 w-5" />
                        Auto-Fill Application
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </ScrollReveal>
        </section>

        {/* Call To Action */}
        <section
          className="relative scroll-mt-28 px-4 py-16 text-center sm:px-6 md:py-24 lg:px-8"
          id="how"
        >
          <div className="absolute inset-x-0 top-1/2 -z-10 h-44 -translate-y-1/2 bg-gradient-to-r from-transparent via-violet-200/45 to-transparent blur-3xl dark:via-violet-500/10" />
          <ScrollReveal>
            <div className="mx-auto max-w-3xl rounded-3xl border border-white/70 bg-white/70 px-6 py-12 shadow-xl shadow-violet-950/10 backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.04] dark:shadow-black/20 sm:px-10">
              <h2 className="text-3xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-4xl">
                Your professional identity, simplified.
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-base leading-7 text-zinc-600 dark:text-zinc-300">
                Create your LinkID in under a minute and share one memorable URL everywhere.
              </p>
              <div className="mt-8">
                <Button
                  size="lg"
                  asChild
                  className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-8 py-6 text-base font-semibold text-white shadow-lg shadow-violet-500/25 transition-all duration-300 hover:-translate-y-0.5 hover:from-violet-500 hover:to-indigo-500 hover:shadow-xl hover:shadow-violet-500/30"
                >
                  <Link href="/login">Get Started</Link>
                </Button>
              </div>
            </div>
          </ScrollReveal>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-violet-200/60 bg-white/45 backdrop-blur-xl dark:border-white/10 dark:bg-black/10">
        <div className="mx-auto max-w-7xl px-6 py-12 md:py-16">
          <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 shadow-lg shadow-violet-500/20">
                  <Link2 className="h-4 w-4 text-white" />
                </div>
                <span className="text-xl font-bold text-zinc-950 dark:text-white">
                  LinkID
                </span>
              </div>
              <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                One identity. Infinite professional links. Built for developers
                who value clean, predictable URLs.
              </p>
              <div className="flex items-center gap-3">
                <FooterIcon
                  href="https://github.com/vishnukothakapu/linkid"
                  label="GitHub"
                >
                  <Github className="h-5 w-5" />
                </FooterIcon>
                <FooterIcon href="https://discord.gg/Ng4q6quFcq" label="Discord">
                  <DiscordIcon className="h-5 w-5" />
                </FooterIcon>
                <FooterIcon
                  href="https://twitter.com/vishnukothakapu"
                  label="Twitter"
                >
                  <svg
                    className="h-5 w-5"
                    fill="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                </FooterIcon>
              </div>
            </div>

            <FooterColumn
              title="Product"
              links={[
                ["Dashboard", "/dashboard"],
                ["Features", "#features"],
                ["Demo", "#demo"],
                ["Get Started", "/login"],
              ]}
            />
            <FooterColumn
              title="Support"
              links={[
                [
                  "Report Issue",
                  "https://github.com/vishnukothakapu/linkid/issues",
                ],
                [
                  "Community",
                  "https://github.com/vishnukothakapu/linkid/discussions",
                ],
                ["Documentation", "/documentation"],
                ["Contact Us", "/contact-us"],
              ]}
            />
            <FooterColumn
              title="Company"
              links={[
                ["About", "/about"],
                ["Privacy Policy", "/privacy"],
                ["Terms of Service", "/terms"],
                ["Status", "/status"],
              ]}
            />
          </div>

          <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-violet-200/60 pt-8 text-sm text-zinc-500 dark:border-white/10 dark:text-zinc-400 md:flex-row">
            <p>
              &copy; {new Date().getFullYear()} LinkID. Built by{" "}
              <span className="font-medium text-zinc-800 dark:text-zinc-200">
                Vishnu Kothakapu
              </span>
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4">
              <span className="flex items-center gap-1.5">
                <Shield className="h-4 w-4 text-violet-600 dark:text-violet-300" />
                Secure & Private
              </span>
              <span className="flex items-center gap-1.5">
                <Globe className="h-4 w-4 text-violet-600 dark:text-violet-300" />
                100% Free
              </span>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}

// Discord SVG icon (not in lucide-react)
function DiscordIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

// Subcomponents definitions remain exactly identical
function SparkDot() {
  return (
    <span className="relative flex h-2.5 w-2.5">
      <span className="absolute inline-flex h-full w-full rounded-full bg-violet-400 opacity-60" />
      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-violet-600 dark:bg-violet-300" />
    </span>
  );
}

function ProofItem({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <CheckCircle2 className="h-4 w-4 text-violet-600 dark:text-violet-300" />
      {children}
    </span>
  );
}

function PreviewLink({
  icon,
  label,
  path,
}: {
  icon: React.ReactNode;
  label: string;
  path: string;
}) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-violet-200/60 bg-white/60 px-4 py-3 shadow-sm shadow-violet-100/50 backdrop-blur-sm transition-all duration-200 hover:border-violet-300/70 hover:bg-white/80 hover:shadow-md dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none dark:hover:border-white/20 dark:hover:bg-white/[0.06] dark:hover:shadow-sm">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-50 text-violet-700 dark:bg-violet-400/10 dark:text-violet-200">
          {icon}
        </div>
        <span className="font-medium text-zinc-800 dark:text-zinc-100">
          {label}
        </span>
      </div>
      <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
        {path}
      </span>
    </div>
  );
}

function StatCard({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-2xl border border-violet-200/60 bg-white/40 px-2 py-5 text-center shadow-lg shadow-violet-500/10 ring-1 ring-violet-200/30 backdrop-blur-2xl sm:px-5 transition-all duration-300 hover:-translate-y-1 hover:border-violet-300/70 hover:bg-white/60 hover:shadow-xl hover:shadow-violet-500/15 dark:border-white/10 dark:bg-white/[0.04] dark:shadow-black/20 dark:ring-0 dark:hover:border-violet-200 dark:hover:shadow-xl dark:hover:shadow-violet-950/10">
      <div className="text-2xl font-black tracking-tight text-violet-700 dark:text-violet-200 sm:text-3xl">
        {value}
      </div>
      <div className="mt-2 text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400 sm:text-sm">
        {label}
      </div>
    </div>
  );
}

function SectionWash() {
  return (
    <div className="absolute inset-x-0 top-0 -z-10 h-48 bg-gradient-to-b from-white/50 to-transparent dark:from-white/[0.03]" />
  );
}

function FeatureCard({
  icon,
  title,
  desc,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-violet-200/60 bg-white/40 p-6 shadow-lg shadow-violet-500/10 ring-1 ring-violet-200/30 backdrop-blur-2xl transition-all duration-300 hover:-translate-y-1.5 hover:border-violet-300/70 hover:bg-white/65 hover:shadow-xl hover:shadow-violet-500/15 dark:border-white/10 dark:bg-white/[0.04] dark:ring-0 dark:shadow-violet-950/5 dark:hover:border-violet-300/30 dark:hover:bg-white/[0.07] dark:hover:shadow-violet-950/10">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/60 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
      <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-violet-100 to-indigo-100 text-violet-700 shadow-sm transition-transform duration-300 group-hover:scale-105 dark:from-violet-400/15 dark:to-indigo-400/10 dark:text-violet-200">
        {icon}
      </div>
      <h3 className="text-lg font-semibold text-zinc-950 transition-colors duration-300 group-hover:text-violet-700 dark:text-white dark:group-hover:text-violet-200">
        {title}
      </h3>
      <p className="mt-3 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
        {desc}
      </p>
    </div>
  );
}
function HowItWorksCard({
  step,
  icon,
  title,
  desc,
}: {
  step: string;
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <div className="group relative overflow-hidden rounded-3xl border border-violet-200/60 bg-white/40 p-6 shadow-lg shadow-violet-500/10 ring-1 ring-violet-200/30 backdrop-blur-2xl transition-all duration-300 hover:-translate-y-1.5 hover:border-violet-300/70 hover:bg-white/65 hover:shadow-xl hover:shadow-violet-500/15 dark:border-white/10 dark:bg-white/[0.04] dark:ring-0 dark:shadow-violet-950/5 dark:hover:border-violet-300/30 dark:hover:bg-white/[0.07]">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/70 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />

      <div className="mb-5 flex items-center justify-between">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-100 to-indigo-100 text-violet-700 shadow-sm transition-transform duration-300 group-hover:scale-105 dark:from-violet-400/15 dark:to-indigo-400/10 dark:text-violet-200">
          {icon}
        </div>

        <span className="rounded-full border border-violet-200/70 bg-white/60 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-violet-700 dark:border-violet-400/20 dark:bg-white/5 dark:text-violet-200">
          {step}
        </span>
      </div>

      <h3 className="text-xl font-bold text-zinc-950 transition-colors duration-300 group-hover:text-violet-700 dark:text-white dark:group-hover:text-violet-200">
        {title}
      </h3>

      <p className="mt-3 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
        {desc}
      </p>
    </div>
  );
}
function DemoRow({
  icon,
  label,
  url,
  href,
}: {
  icon: React.ReactNode;
  label: string;
  url: string;
  href?: string;
}) {
  const destination = href ? href : `https://${url}`;
  return (
    <Link
      href={destination}
      target="_blank"
      rel="noopener noreferrer"
      className="group block"
    >
      <div className="flex min-w-0 w-full overflow-hidden items-center justify-between gap-4 rounded-2xl border border-violet-200/60 bg-white/60 px-4 py-4 shadow-sm shadow-violet-100/50 backdrop-blur-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-violet-300/70 hover:bg-white/85 hover:shadow-lg hover:shadow-violet-500/10 dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none dark:hover:border-white/10 dark:hover:bg-white/[0.07] dark:hover:shadow-none sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700 transition-colors duration-300 group-hover:bg-violet-600 group-hover:text-white dark:bg-violet-400/10 dark:text-violet-200">
            {icon}
          </div>
          <span className="font-medium text-zinc-900 dark:text-zinc-100">
            {label}
          </span>
        </div>
        <div className="flex min-w-0 w-0 flex-1 items-center gap-2 overflow-hidden font-mono text-xs text-zinc-500 dark:text-zinc-400 sm:text-sm">
          <span className="truncate block max-w-full">{url}</span>
          <ArrowUpRight className="h-4 w-4 shrink-0 opacity-50 transition-all duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-violet-600 group-hover:opacity-100 dark:group-hover:text-violet-300" />
        </div>
      </div>
    </Link>
  );
}

function FooterIcon({
  href,
  label,
  children,
}: {
  href: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      className="flex h-10 w-10 items-center justify-center rounded-xl border border-violet-200/70 bg-white/60 text-zinc-500 transition-all duration-300 hover:-translate-y-0.5 hover:border-violet-300 hover:text-violet-700 hover:shadow-md dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-400 dark:hover:text-violet-200"
    >
      {children}
    </Link>
  );
}

function FooterColumn({
  title,
  links,
}: {
  title: string;
  links: Array<[string, string]>;
}) {
  return (
    <div className="space-y-4">
      <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
        {title}
      </h3>
      <div className="space-y-3">
        {links.map(([label, href]) => {
          const isExternal = href.startsWith("http");

          return (
            <Link
              key={href}
              href={href}
              target={isExternal ? "_blank" : undefined}
              rel={isExternal ? "noopener noreferrer" : undefined}
              className="block text-sm text-zinc-600 transition-colors duration-300 hover:text-violet-700 dark:text-zinc-400 dark:hover:text-violet-200"
            >
              {label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
