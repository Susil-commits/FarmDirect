import { useState } from 'react';
import {
  ArrowRight, Leaf, TrendingUp, Users, Smartphone,
  BarChart3, Shield, CreditCard, Sparkles, ChevronDown, CheckCircle2,
} from 'lucide-react';
import Button from '../components/common/Button';
import PageTransition from '../components/common/PageTransition.jsx';
import ScrollAnimation from '../components/common/ScrollAnimation';
import { useRouter } from '../hooks/useRouter';
import { useAuth } from '../context/AuthContext';

export default function JoinAsFarmer() {
  const { navigate } = useRouter();
  const { user } = useAuth();
  const [openFaq, setOpenFaq] = useState(0);

  const isFarmer = user?.role === 'farmer';

  const handlePrimaryCta = () => {
    if (isFarmer) {
      navigate('/farmer/dashboard');
    } else {
      navigate('/auth/register?role=farmer');
    }
  };

  const benefits = [
    {
      icon: TrendingUp,
      title: 'Increase Direct Sales',
      desc: 'Reach verified buyers and institutions directly without middlemen eroding your harvest value.',
    },
    {
      icon: Users,
      title: 'Direct Buyer Relationships',
      desc: 'Negotiate transparently with repeat buyers who value freshness, quality, and farm provenance.',
    },
    {
      icon: CreditCard,
      title: 'Better Margins',
      desc: 'Keep 85%+ of your harvest value with transparent farm-gate pricing and zero broker commissions.',
    },
    {
      icon: Smartphone,
      title: 'Simple Multilingual Tools',
      desc: 'Manage inventory, offers, and orders effortlessly across English, Hindi, and Odia.',
    },
    {
      icon: BarChart3,
      title: 'AI Price & Stock Insights',
      desc: 'Get 14-day price trend guidance, low-stock alerts, and weekly performance summaries.',
    },
    {
      icon: Shield,
      title: 'Protected Direct Payouts',
      desc: 'Verified Razorpay and COD order tracking with clear settlement status on every completed batch.',
    },
  ];

  const stats = [
    { metric: '650+', label: 'Active Farmers', desc: 'Growing network of KYC-verified growers' },
    { metric: '40%+', label: 'Avg. Margin Uplift', desc: 'Compared to traditional mandi brokerage' },
    { metric: '4–12h', label: 'Dispatch Window', desc: 'Faster farm-to-buyer freshness turnaround' },
    { metric: '3 Langs', label: 'Regional Access', desc: 'English, Hindi & Odia platform parity' },
  ];

  const steps = [
    {
      number: '01',
      title: 'Create Farmer Account',
      desc: 'Sign up in under 2 minutes with your farm contact details.',
      details: ['Enter basic farm details', 'Verify email & phone', 'Select Farmer role'],
    },
    {
      number: '02',
      title: 'Complete KYC Verification',
      desc: 'Upload your Government ID & farm proof to build buyer trust.',
      details: ['Farm location & details', 'ID & land documentation', 'Fast admin verification'],
    },
    {
      number: '03',
      title: 'List Fresh Harvests',
      desc: 'Add crops with photos, pricing, quantity, and AI quality review.',
      details: ['Upload produce photos', 'Set your own fair price', 'Automatic batch QR code'],
    },
    {
      number: '04',
      title: 'Receive & Fulfill Orders',
      desc: 'Accept buyer offers, track pickup status, and grow repeat trade.',
      details: ['Real-time offer alerts', 'Order status timeline', 'Transparent payout tracking'],
    },
  ];

  const testimonials = [
    {
      quote: 'FarmDirect helped me grow my direct revenue substantially. Dealing straight with buyers means far better margins for my family.',
      name: 'Rajesh Kumar',
      farm: 'Kumar Organic Farm, Gujarat',
    },
    {
      quote: 'Listing crops and tracking orders in one clean dashboard saves hours every week so I can focus on the harvest.',
      name: 'Priya Singh',
      farm: 'Fresh Harvest Farm, Punjab',
    },
    {
      quote: 'Direct price negotiation and verified buyers gave our vegetable cooperative confidence to sell larger batches online.',
      name: 'Vikram Patel',
      farm: 'Patel Vegetable Gardens, Maharashtra',
    },
  ];

  const faqs = [
    {
      q: 'Is there a registration fee?',
      a: 'No. Signing up and creating your verified farmer profile is completely free with zero middleman brokerage commissions.',
    },
    {
      q: 'How and when do I get paid?',
      a: 'Buyers pay via Razorpay online checkout or Cash on Delivery at pickup. Order payment status is tracked transparently inside your Farmer Dashboard, with settlements processed promptly after order completion.',
    },
    {
      q: 'Can I set and negotiate my own prices?',
      a: 'Yes. You have full control over listing prices and can accept, reject, or counter bulk offers from verified buyers directly.',
    },
    {
      q: 'What documents are needed for KYC?',
      a: 'A valid Government ID along with basic farm/address verification helps keep the marketplace trustworthy for both farmers and buyers.',
    },
    {
      q: 'Can I sell multiple crop varieties at once?',
      a: 'Absolutely. List as many crop varieties as you harvest, restock inventory anytime, and get automated low-stock alerts.',
    },
    {
      q: 'What if I need help with an order?',
      a: 'Our Support Center is available to assist with order disputes, verification questions, and technical onboarding.',
    },
  ];

  return (
    <PageTransition>
      <div className="min-h-screen bg-[#FBF8F3] text-[#132E20] font-sans-body">
        {/* Hero */}
        <section className="pt-32 pb-20 px-4 md:px-8 max-w-6xl mx-auto text-center">
          <ScrollAnimation className="scroll-slide">
            <div className="inline-flex items-center gap-2 bg-[#F4EFE6] border border-[#132E20]/15 px-3.5 py-1.5 rounded-full text-xs font-bold tracking-wider uppercase text-[#132E20] mb-6">
              <Sparkles className="w-3.5 h-3.5 text-[#D97736]" aria-hidden="true" />
              <span>Direct Farmer Registration</span>
            </div>

            <h1 className="font-serif-display text-5xl sm:text-6xl md:text-7xl font-normal leading-[0.98] tracking-tight max-w-4xl mx-auto">
              Grow Your Farm Business <span className="italic text-[#D97736]">Direct.</span>
            </h1>

            <p className="font-sans-body text-base md:text-lg text-[#132E20]/75 mt-6 max-w-2xl mx-auto leading-relaxed">
              Skip distributor cuts. Sell fresh produce directly to verified buyers. Keep 85%+ margin and build lasting farm-to-buyer partnerships.
            </p>

            <div className="flex flex-col sm:flex-row gap-3.5 justify-center mt-9">
              <Button
                variant="primary"
                size="lg"
                className="flex items-center gap-2 justify-center bg-[#132E20] hover:bg-[#1B3B2B] text-[#FBF8F3] font-bold rounded-full px-8 py-3.5 shadow-lg cursor-pointer"
                onClick={handlePrimaryCta}
              >
                <Leaf size={18} className="text-[#D97736]" aria-hidden="true" />
                <span>{isFarmer ? 'Go to Farmer Dashboard' : 'Start as a Farmer'}</span>
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="flex items-center gap-2 justify-center border border-[#132E20]/25 bg-white/80 hover:bg-[#F4EFE6] text-[#132E20] font-semibold rounded-full px-7 py-3.5 cursor-pointer"
                onClick={() => navigate('/how-it-works')}
              >
                <span>See How It Works</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Button>
            </div>
          </ScrollAnimation>
        </section>

        {/* Benefits */}
        <section className="py-20 px-4 md:px-8 border-t border-[#132E20]/10">
          <div className="max-w-6xl mx-auto">
            <ScrollAnimation className="scroll-slide mb-14 text-center">
              <span className="text-xs font-bold uppercase tracking-widest text-[#D97736] bg-[#D97736]/10 px-3.5 py-1.5 rounded-full border border-[#D97736]/20 inline-block mb-3">
                Farmer Advantages
              </span>
              <h2 className="font-serif-display text-4xl md:text-5xl font-bold text-[#132E20] tracking-tight mb-3">
                Why Join FarmDirect?
              </h2>
              <p className="text-base md:text-lg text-[#132E20]/70 max-w-2xl mx-auto">
                Tools built to protect your margins, save time, and connect you straight with serious buyers.
              </p>
            </ScrollAnimation>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {benefits.map((benefit, i) => {
                const Icon = benefit.icon;
                return (
                  <ScrollAnimation key={benefit.title} className="scroll-slide h-full" style={{ animationDelay: `${i * 0.05}s` }}>
                    <div className="h-full bg-white/90 border border-[#132E20]/12 rounded-3xl p-7 shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-300">
                      <div className="w-12 h-12 rounded-2xl bg-[#132E20] flex items-center justify-center mb-5 shadow-sm">
                        <Icon className="w-5 h-5 text-[#D97736]" aria-hidden="true" />
                      </div>
                      <h3 className="font-serif-display text-2xl font-bold text-[#132E20] mb-2">{benefit.title}</h3>
                      <p className="text-sm text-[#132E20]/75 leading-relaxed">{benefit.desc}</p>
                    </div>
                  </ScrollAnimation>
                );
              })}
            </div>
          </div>
        </section>

        {/* Stats */}
        <section className="py-20 px-4 md:px-8 bg-[#132E20] text-[#FBF8F3]">
          <div className="max-w-6xl mx-auto">
            <ScrollAnimation className="scroll-slide mb-12 text-center">
              <h2 className="font-serif-display text-4xl md:text-5xl font-bold tracking-tight">
                FarmDirect by the Numbers
              </h2>
            </ScrollAnimation>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {stats.map((stat, i) => (
                <ScrollAnimation key={stat.label} className="scroll-slide" style={{ animationDelay: `${i * 0.06}s` }}>
                  <div className="text-center bg-[#1B3B2B] border border-white/10 rounded-3xl p-7 h-full">
                    <div className="font-serif-display text-4xl md:text-5xl font-bold text-[#D97736] mb-2">
                      {stat.metric}
                    </div>
                    <h3 className="text-base font-bold text-[#FBF8F3] mb-1.5">{stat.label}</h3>
                    <p className="text-xs text-[#FBF8F3]/70 leading-relaxed">{stat.desc}</p>
                  </div>
                </ScrollAnimation>
              ))}
            </div>
          </div>
        </section>

        {/* Steps */}
        <section className="py-20 px-4 md:px-8">
          <div className="max-w-6xl mx-auto">
            <ScrollAnimation className="scroll-slide mb-14 text-center">
              <h2 className="font-serif-display text-4xl md:text-5xl font-bold text-[#132E20] tracking-tight mb-3">
                Getting Started is Simple
              </h2>
              <p className="text-base md:text-lg text-[#132E20]/70 max-w-2xl mx-auto">
                Four clear steps from registration to your first direct harvest order.
              </p>
            </ScrollAnimation>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {steps.map((step, i) => (
                <ScrollAnimation key={step.number} className="scroll-slide h-full" style={{ animationDelay: `${i * 0.06}s` }}>
                  <div className="relative h-full bg-white/90 border border-[#132E20]/12 rounded-3xl p-6 shadow-sm flex flex-col justify-between">
                    <div>
                      <span className="font-serif-display text-3xl font-extrabold text-[#D97736] block mb-3">
                        {step.number}
                      </span>
                      <h3 className="font-serif-display text-2xl font-bold text-[#132E20] mb-2">{step.title}</h3>
                      <p className="text-sm text-[#132E20]/70 mb-4 leading-relaxed">{step.desc}</p>
                    </div>
                    <ul className="space-y-2 pt-4 border-t border-[#132E20]/10">
                      {step.details.map((detail) => (
                        <li key={detail} className="flex items-start gap-2 text-xs font-medium text-[#132E20]/80">
                          <CheckCircle2 className="w-4 h-4 text-[#84A98C] shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{detail}</span>
                        </li>
                      ))}
                    </ul>
                    {i < steps.length - 1 && (
                      <div className="hidden lg:flex absolute top-1/2 -right-3.5 -translate-y-1/2 z-10 w-7 h-7 rounded-full bg-[#F4EFE6] border border-[#132E20]/15 items-center justify-center" aria-hidden="true">
                        <ArrowRight size={14} className="text-[#D97736]" />
                      </div>
                    )}
                  </div>
                </ScrollAnimation>
              ))}
            </div>
          </div>
        </section>

        {/* Testimonials */}
        <section className="py-20 px-4 md:px-8 bg-[#F4EFE6] border-y border-[#132E20]/10">
          <div className="max-w-6xl mx-auto">
            <ScrollAnimation className="scroll-slide mb-12 text-center">
              <h2 className="font-serif-display text-4xl md:text-5xl font-bold text-[#132E20] tracking-tight">
                What Farmers Are Saying
              </h2>
            </ScrollAnimation>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {testimonials.map((item, i) => (
                <ScrollAnimation key={item.name} className="scroll-slide h-full" style={{ animationDelay: `${i * 0.06}s` }}>
                  <figure className="h-full bg-white border border-[#132E20]/10 rounded-3xl p-7 shadow-sm flex flex-col justify-between">
                    <div>
                      <div className="flex gap-1 mb-4 text-[#D97736]" aria-label="5 out of 5 stars">
                        {[...Array(5)].map((_, j) => (
                          <span key={j} aria-hidden="true" className="text-base">★</span>
                        ))}
                      </div>
                      <blockquote className="text-sm text-[#132E20]/80 leading-relaxed mb-6">
                        “{item.quote}”
                      </blockquote>
                    </div>
                    <figcaption className="border-t border-[#132E20]/10 pt-4">
                      <p className="font-bold text-sm text-[#132E20]">{item.name}</p>
                      <p className="text-xs text-[#132E20]/60">{item.farm}</p>
                    </figcaption>
                  </figure>
                </ScrollAnimation>
              ))}
            </div>
          </div>
        </section>

        {/* Accessible Interactive FAQ Accordion */}
        <section className="py-20 px-4 md:px-8">
          <div className="max-w-3xl mx-auto">
            <ScrollAnimation className="scroll-slide mb-12 text-center">
              <h2 className="font-serif-display text-4xl md:text-5xl font-bold text-[#132E20] tracking-tight">
                Farmer FAQ
              </h2>
            </ScrollAnimation>

            <div className="space-y-3">
              {faqs.map((item, i) => {
                const isOpen = openFaq === i;
                const panelId = `farmer-faq-panel-${i}`;
                return (
                  <div
                    key={item.q}
                    className="bg-white border border-[#132E20]/12 rounded-2xl overflow-hidden shadow-sm transition-shadow hover:shadow-md"
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => setOpenFaq(isOpen ? -1 : i)}
                      className="w-full px-6 py-5 flex items-center justify-between gap-4 text-left font-bold text-sm md:text-base text-[#132E20] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D97736]"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`w-5 h-5 text-[#D97736] shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                    {isOpen && (
                      <div id={panelId} className="px-6 pb-5 text-sm text-[#132E20]/75 leading-relaxed border-t border-[#132E20]/5 pt-3">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="py-20 px-4 md:px-8">
          <ScrollAnimation className="scroll-slide">
            <div className="max-w-5xl mx-auto rounded-[2.5rem] bg-[#132E20] text-[#FBF8F3] px-6 py-16 md:px-14 text-center shadow-xl border border-white/10">
              <h2 className="font-serif-display text-4xl md:text-5xl font-bold mb-4 tracking-tight">
                Ready to Grow Your Farm Business?
              </h2>
              <p className="text-base md:text-lg text-[#FBF8F3]/75 mb-9 max-w-2xl mx-auto">
                Join hundreds of verified farmers earning fairer margins directly on FarmDirect.
              </p>
              <div className="flex flex-col sm:flex-row gap-3.5 justify-center">
                <Button
                  variant="primary"
                  size="lg"
                  className="flex items-center gap-2 justify-center bg-[#D97736] hover:bg-[#C86428] text-white font-bold rounded-full px-8 py-3.5 shadow-lg cursor-pointer"
                  onClick={handlePrimaryCta}
                >
                  <Leaf size={18} aria-hidden="true" />
                  <span>{isFarmer ? 'Open Farmer Dashboard' : 'Register as Farmer'}</span>
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  className="border border-white/30 text-[#FBF8F3] bg-white/10 hover:bg-white/20 font-semibold rounded-full px-7 py-3.5 cursor-pointer"
                  onClick={() => navigate(isFarmer ? '/create-crop' : '/auth/login')}
                >
                  {isFarmer ? 'List a New Crop' : 'Already a Farmer? Login'}
                </Button>
              </div>
            </div>
          </ScrollAnimation>
        </section>
      </div>
    </PageTransition>
  );
}
