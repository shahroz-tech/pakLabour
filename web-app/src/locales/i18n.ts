import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const resources = {
  en: {
    translation: {
      appName: 'Pak-Labour',
      tagline: 'Find Skilled Construction Workers Near You',
      heroSubtitle:
        'Connect with trusted masons, electricians, plumbers, painters, carpenters, and contractors across Pakistan. Compare prices and pay step-by-step by milestone.',
      findWorkers: 'Find Workers',
      findJobs: 'Find Jobs',
      postJob: 'Post a Job',
      sendYourPrice: 'Send Your Price',
      approveCompletedWork: 'Approve Completed Work',
      requestChanges: 'Request Changes',
      withdrawMoney: 'Withdraw Money',
      fundMilestone: 'Fund Milestone',
      startWork: 'Start Work',
      submitWork: 'Submit Completed Work',
      raiseDispute: 'Report a Problem',
      signIn: 'Sign In',
      createAccount: 'Create Account',
      logout: 'Log Out',
      dashboard: 'Dashboard',
      myProjects: 'My Projects',
      myOrders: 'My Orders',
      messages: 'Messages',
      earnings: 'Earnings',
      profile: 'Profile & Settings',
      howItWorks: 'How It Works',
      categories: 'Categories',
      aboutUs: 'About Us',
      helpFaq: 'Help & FAQ',
      contactUs: 'Contact Us',
      switchToWorker: 'Switch to Worker Mode',
      switchToCustomer: 'Switch to Customer Mode',
      language: 'Language',
      verified: 'Verified',
      notVerified: 'Not Verified',
      easypaisa: 'Easypaisa',
      jazzcash: 'JazzCash'
    }
  },
  ur: {
    translation: {
      appName: 'پاک لیبر',
      tagline: 'اپنے قریب ماہر مزدور اور مستری تلاش کریں',
      heroSubtitle:
        'پاکستان بھر میں مستری، الیکٹریشن، پلمبر، پینٹر، بڑھئی اور ٹھیکیدار سے رابطہ کریں۔ ریٹ دیکھیں اور کام کے مرحلے کے مطابق محفوظ ادائیگی کریں۔',
      findWorkers: 'مزدور تلاش کریں',
      findJobs: 'کام تلاش کریں',
      postJob: 'کام پوسٹ کریں',
      sendYourPrice: 'اپنا ریٹ بھیجیں',
      approveCompletedWork: 'مکمل کام منظور کریں',
      requestChanges: 'تبدیلی کی درخواست کریں',
      withdrawMoney: 'پیسے نکلوائیں',
      fundMilestone: 'مرحلے کی رقم جمع کریں',
      startWork: 'کام شروع کریں',
      submitWork: 'مکمل کام جمع کرائیں',
      raiseDispute: 'مسئلہ رپورٹ کریں',
      signIn: 'لاگ ان کریں',
      createAccount: 'نیا اکاؤنٹ بنائیں',
      logout: 'لاگ آؤٹ',
      dashboard: 'ڈیش بورڈ',
      myProjects: 'میرے پروجیکٹس',
      myOrders: 'میرے آرڈرز',
      messages: 'پیغامات',
      earnings: 'کمائی',
      profile: 'پروفائل اور سیٹنگز',
      howItWorks: 'یہ کیسے کام کرتا ہے',
      categories: 'شعبے',
      aboutUs: 'ہمارے بارے میں',
      helpFaq: 'مدد اور سوالات',
      contactUs: 'رابطہ کریں',
      switchToWorker: 'ورکر موڈ میں جائیں',
      switchToCustomer: 'کسٹمر موڈ میں جائیں',
      language: 'زبان',
      verified: 'تصدیق شدہ',
      notVerified: 'غیر تصدیق شدہ',
      easypaisa: 'ایزی پیسہ',
      jazzcash: 'جاز کیش'
    }
  }
  // Structure prepared for Punjabi ('pa') in future releases
};

i18n.use(initReactI18next).init({
  resources,
  lng: (typeof window !== 'undefined' && localStorage.getItem('paklabour_lang')) || 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false }
});

export function applyDocumentLanguage(lang: 'en' | 'ur') {
  i18n.changeLanguage(lang);
  if (typeof window !== 'undefined') {
    localStorage.setItem('paklabour_lang', lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
  }
}

export default i18n;
