import { ArrowUpRight, Sprout } from 'lucide-react';

export default function GiantBrandFooter({ onNavigate }) {
  const products = [
    { label: 'FarmDirect Harvests', tag: 'Live', href: '/marketplace', desc: 'Fresh daily produce from verified growers' },
    { label: 'Direct Farmer Directory', tag: 'Verified', href: '/marketplace', desc: 'Connect straight with regional farms' },
    { label: 'Harvest Notetaker & Audio', tag: 'New', href: '/pipeline', desc: 'AI-assisted multilingual crop listing tools' },
    { label: 'Soil Traceability QR', tag: 'Certified', href: '/how-it-works', desc: 'Batch provenance from field to doorstep' },
  ];

  const getStartedLinks = [
    { label: 'Browse Marketplace', href: '/marketplace' },
    { label: 'Join as a Farmer', href: '/join-farmer' },
    { label: 'Fair Pricing Charter', href: '/about' },
    { label: 'How It Works', href: '/how-it-works' },
  ];

  const resources = [
    { label: 'Live AI & Event Pipeline', href: '/pipeline' },
    { label: 'Case Studies', href: '/about' },
    { label: 'Pricing & Transparency', href: '/pricing' },
    { label: 'Direct Logistics Guide', href: '/support' },
    { label: 'Contact Us', href: '/contact' },
  ];

  const company = [
    { label: 'About FarmDirect', href: '/about' },
    { label: 'Refund Policy', href: '/refund' },
    { label: 'Privacy & Security', href: '/privacy' },
    { label: 'Terms of Trade', href: '/terms' },
    { label: 'Support Center', href: '/support' },
  ];

  const handleLinkClick = (e, href) => {
    if (onNavigate && href.startsWith('/')) {
      e.preventDefault();
      onNavigate(href);
    }
  };

  return (
    <footer className="relative bg-[#FBF8F3] text-[#132E20] pt-16 pb-12 overflow-hidden border-t border-[#132E20]/10">
      <div className="max-w-6xl mx-auto px-4 md:px-8 relative z-10">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-16">
          {products.map((p) => (
            <button
              key={p.label}
              type="button"
              className="w-full text-left bg-white/85 backdrop-blur-sm border border-[#132E20]/12 rounded-3xl p-6 shadow-sm hover:shadow-md hover:border-[#D97736]/30 transition-all flex items-center justify-between gap-4 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D97736] focus-visible:ring-offset-2"
              onClick={() => onNavigate && onNavigate(p.href)}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 shrink-0 rounded-2xl bg-[#132E20] text-[#FBF8F3] flex items-center justify-center">
                  <Sprout className="w-5 h-5 text-[#D97736]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <span className="font-serif-display text-xl font-bold text-[#132E20] block truncate">
                    {p.label}
                  </span>
                  <span className="font-sans-body text-xs text-[#132E20]/65 block">
                    {p.desc}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {p.tag && (
                  <span className="font-sans-body text-[10px] font-extrabold bg-[#D97736]/15 text-[#B4581F] px-2.5 py-1 rounded-full uppercase tracking-wider">
                    {p.tag}
                  </span>
                )}
                <ArrowUpRight className="w-4 h-4 text-[#132E20]/40 group-hover:text-[#D97736] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" aria-hidden="true" />
              </div>
            </button>
          ))}
        </div>

        <nav aria-label="Footer navigation" className="grid grid-cols-1 sm:grid-cols-3 gap-8 pb-16 border-b border-[#132E20]/10">
          <div>
            <h4 className="font-sans-body text-xs font-bold uppercase tracking-wider text-[#132E20]/60 mb-4">
              Get Started
            </h4>
            <ul className="space-y-2.5 text-sm font-medium">
              {getStartedLinks.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    onClick={(e) => handleLinkClick(e, link.href)}
                    className="hover:text-[#D97736] transition-colors rounded-sm"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-sans-body text-xs font-bold uppercase tracking-wider text-[#132E20]/60 mb-4">
              Resources
            </h4>
            <ul className="space-y-2.5 text-sm font-medium">
              {resources.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    onClick={(e) => handleLinkClick(e, link.href)}
                    className="hover:text-[#D97736] transition-colors rounded-sm"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-sans-body text-xs font-bold uppercase tracking-wider text-[#132E20]/60 mb-4">
              Company
            </h4>
            <ul className="space-y-2.5 text-sm font-medium">
              {company.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    onClick={(e) => handleLinkClick(e, link.href)}
                    className="hover:text-[#D97736] transition-colors rounded-sm"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </nav>

        <div className="pt-10 pb-6 text-center overflow-hidden" aria-hidden="true">
          <p className="font-serif-display text-[15vw] sm:text-[14vw] md:text-[13vw] font-bold text-[#132E20] leading-none tracking-tighter select-none opacity-95">
            FarmDirect
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between text-xs text-[#132E20]/65 pt-4 border-t border-[#132E20]/10 gap-3">
          <span>© 2026 FarmDirect. All rights reserved.</span>
          <div className="flex items-center gap-5 font-medium">
            <a href="/privacy" onClick={(e) => handleLinkClick(e, '/privacy')} className="hover:text-[#132E20] transition-colors">Privacy</a>
            <a href="/terms" onClick={(e) => handleLinkClick(e, '/terms')} className="hover:text-[#132E20] transition-colors">Terms</a>
            <a href="/support" onClick={(e) => handleLinkClick(e, '/support')} className="hover:text-[#132E20] transition-colors">Data Controls</a>
          </div>
        </div>
      </div>
    </footer>
  );
}
