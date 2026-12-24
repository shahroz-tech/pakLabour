import { useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Globe, Hammer, Menu, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { applyDocumentLanguage } from '@/locales/i18n';
import { useAuthStore } from '@/stores/authStore';

export function PublicLayout() {
  const { t } = useTranslation();
  const { user, language, setLanguage } = useAuthStore();
  const [mobileOpen, setMobileOpen] = useState(false);

  const toggleLanguage = () => {
    const next = language === 'ur' ? 'en' : 'ur';
    setLanguage(next);
    applyDocumentLanguage(next);
  };

  const dashboardPath = user?.activeRole === 'WORKER' ? '/worker/dashboard' : '/customer/dashboard';

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-navy text-amber-400">
              <Hammer className="h-5 w-5" />
            </span>
            <span className="text-xl font-extrabold tracking-tight text-navy">{t('appName')}</span>
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-semibold text-slate-700 md:flex">
            <Link to="/workers" className="hover:text-navy">
              {t('findWorkers')}
            </Link>
            <Link to="/jobs" className="hover:text-navy">
              {t('findJobs')}
            </Link>
            <Link to="/categories" className="hover:text-navy">
              {t('categories')}
            </Link>
            <Link to="/how-it-works" className="hover:text-navy">
              {t('howItWorks')}
            </Link>
            <Link to="/faq" className="hover:text-navy">
              {t('helpFaq')}
            </Link>
          </nav>

          <div className="hidden items-center gap-2.5 md:flex">
            <Button variant="ghost" size="sm" onClick={toggleLanguage} aria-label="Toggle language">
              <Globe className="h-4 w-4" />
              <span>{language === 'ur' ? 'English' : 'اردو'}</span>
            </Button>
            {user ? (
              <Button asChild>
                <Link to={dashboardPath}>{t('dashboard')}</Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="outline">
                  <Link to="/login">{t('signIn')}</Link>
                </Button>
                <Button asChild variant="accent">
                  <Link to="/register">{t('createAccount')}</Link>
                </Button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 text-slate-700 md:hidden"
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 md:hidden">
            <div className="flex flex-col gap-3 text-sm font-semibold text-slate-800">
              <Link to="/workers" onClick={() => setMobileOpen(false)} className="py-1.5">
                {t('findWorkers')}
              </Link>
              <Link to="/jobs" onClick={() => setMobileOpen(false)} className="py-1.5">
                {t('findJobs')}
              </Link>
              <Link to="/categories" onClick={() => setMobileOpen(false)} className="py-1.5">
                {t('categories')}
              </Link>
              <Link to="/how-it-works" onClick={() => setMobileOpen(false)} className="py-1.5">
                {t('howItWorks')}
              </Link>
              <Link to="/faq" onClick={() => setMobileOpen(false)} className="py-1.5">
                {t('helpFaq')}
              </Link>
              <div className="mt-2 flex flex-col gap-2 border-t border-slate-100 pt-3">
                <Button variant="ghost" onClick={toggleLanguage}>
                  <Globe className="h-4 w-4" />
                  <span>{language === 'ur' ? 'Switch to English' : 'اردو میں تبدیل کریں'}</span>
                </Button>
                {user ? (
                  <Button asChild>
                    <Link to={dashboardPath} onClick={() => setMobileOpen(false)}>
                      {t('dashboard')}
                    </Link>
                  </Button>
                ) : (
                  <>
                    <Button asChild variant="outline">
                      <Link to="/login" onClick={() => setMobileOpen(false)}>
                        {t('signIn')}
                      </Link>
                    </Button>
                    <Button asChild variant="accent">
                      <Link to="/register" onClick={() => setMobileOpen(false)}>
                        {t('createAccount')}
                      </Link>
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-navy text-slate-200">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
          <div>
            <div className="flex items-center gap-2">
              <Hammer className="h-5 w-5 text-amber-400" />
              <span className="text-lg font-extrabold text-white">{t('appName')}</span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Connecting Pakistani homeowners, businesses, and contractors with verified construction workers through transparent milestone tracking.
            </p>
          </div>
          <div>
            <h4 className="text-sm font-bold uppercase tracking-wider text-amber-400">Marketplace</h4>
            <ul className="mt-3 space-y-2 text-sm">
              <li><Link to="/workers" className="hover:text-white">{t('findWorkers')}</Link></li>
              <li><Link to="/jobs" className="hover:text-white">{t('findJobs')}</Link></li>
              <li><Link to="/categories" className="hover:text-white">{t('categories')}</Link></li>
              <li><Link to="/how-it-works" className="hover:text-white">{t('howItWorks')}</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-sm font-bold uppercase tracking-wider text-amber-400">Company &amp; Support</h4>
            <ul className="mt-3 space-y-2 text-sm">
              <li><Link to="/about" className="hover:text-white">{t('aboutUs')}</Link></li>
              <li><Link to="/faq" className="hover:text-white">{t('helpFaq')}</Link></li>
              <li><Link to="/contact" className="hover:text-white">{t('contactUs')}</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-sm font-bold uppercase tracking-wider text-amber-400">Legal</h4>
            <ul className="mt-3 space-y-2 text-sm">
              <li><Link to="/terms" className="hover:text-white">Terms &amp; Conditions</Link></li>
              <li><Link to="/privacy" className="hover:text-white">Privacy Policy</Link></li>
              <li><Link to="/delete-account" className="hover:text-white">Delete Account</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-slate-700/70 px-4 py-4 text-center text-xs text-slate-400">
          © {new Date().getFullYear()} Pak-Labour Pakistan. Zero-fee direct peer-to-peer marketplace.
        </div>
      </footer>
    </div>
  );
}
