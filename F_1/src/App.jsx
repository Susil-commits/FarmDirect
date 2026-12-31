import { useRouter } from './hooks/useRouter';
import { useAuth } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { WishlistProvider } from './context/WishlistContext';
import { ToastProvider } from './context/ToastContext';
import { NotificationProvider } from './context/NotificationContext';
import { ChatProvider } from './context/ChatContext';
import { RecentlyViewedProvider } from './context/RecentlyViewedContext';
import { RealtimeProvider } from './context/RealtimeContext';
import Navbar from './components/shared/Navbar';
import Footer from './components/shared/Footer';
import GlobalPageLoader from './components/common/GlobalPageLoader';
import PageLoader from './components/common/PageLoader';
import ErrorBoundary from './components/common/ErrorBoundary';
import NetworkStatusBanner from './components/common/NetworkStatusBanner';
import AgriBotWidget from './components/ai/AgriBotWidget';
import { Suspense, useEffect, useRef } from 'react';

import { lazyWithRetry as lazy } from './utils/lazyWithRetry';

const Home = lazy(() => import('./pages/Home'));
const Marketplace = lazy(() => import('./pages/Marketplace'));
const Pipeline = lazy(() => import('./pages/Pipeline'));
const CropDetail = lazy(() => import('./pages/CropDetail'));
const CreateCrop = lazy(() => import('./pages/CreateCrop'));
const EditCrop = lazy(() => import('./pages/EditCrop'));
const FarmerProfile = lazy(() => import('./pages/FarmerProfile'));
const About = lazy(() => import('./pages/About'));
const Contact = lazy(() => import('./pages/Contact'));
const StartShopping = lazy(() => import('./pages/StartShopping'));
const JoinAsFarmer = lazy(() => import('./pages/JoinAsFarmer'));
const Login = lazy(() => import('./pages/auth/Login'));
const Register = lazy(() => import('./pages/auth/Register'));
const ShoppingCart = lazy(() => import('./pages/ShoppingCart'));
const OrderConfirmation = lazy(() => import('./pages/OrderConfirmation'));
const Wishlist = lazy(() => import('./pages/Wishlist'));
const UserProfile = lazy(() => import('./pages/UserProfile'));
const ProductComparison = lazy(() => import('./pages/ProductComparison'));
const PendingVerification = lazy(() => import('./pages/PendingVerification'));
const AdminProfile = lazy(() => import('./pages/AdminProfile'));
const AdminDashboardStats = lazy(() => import('./pages/dashboards/AdminDashboardStats'));
const AdminApprovals = lazy(() => import('./pages/dashboards/AdminApprovals'));
const AdminManagement = lazy(() => import('./pages/dashboards/AdminManagement'));
const AdminUsers = lazy(() => import('./pages/dashboards/AdminUsers'));
const AdminCrops = lazy(() => import('./pages/dashboards/AdminCrops'));
const AdminOrders = lazy(() => import('./pages/dashboards/AdminOrders'));
const AdminNotifications = lazy(() => import('./pages/dashboards/AdminNotifications'));
const FarmerDashboard = lazy(() => import('./pages/FarmerDashboard'));
const BuyerDashboard = lazy(() => import('./pages/BuyerDashboard'));
const Checkout = lazy(() => import('./pages/Checkout'));
const OrderTracking = lazy(() => import('./pages/OrderTracking'));
const SearchResults = lazy(() => import('./pages/SearchResults'));
const FarmerVerification = lazy(() => import('./pages/verification/FarmerVerification'));
const BuyerVerification = lazy(() => import('./pages/verification/BuyerVerification'));
const VerificationProgress = lazy(() => import('./pages/verification/VerificationProgress'));
const KYCCongrats = lazy(() => import('./pages/verification/KYCCongrats'));
const KYCSorry = lazy(() => import('./pages/verification/KYCSorry'));
const AdminVerification = lazy(() => import('./pages/admin/AdminVerification'));
const AdminDocuments = lazy(() => import('./pages/admin/AdminDocuments'));
const AdminQueries = lazy(() => import('./pages/admin/AdminQueries'));
const AdminMessages = lazy(() => import('./pages/admin/AdminMessages'));
const OrderDetails = lazy(() => import('./pages/OrderDetails'));
const Privacy = lazy(() => import('./pages/Privacy'));
const Terms = lazy(() => import('./pages/Terms'));
const Refund = lazy(() => import('./pages/Refund'));
const Pricing = lazy(() => import('./pages/Pricing'));
const Support = lazy(() => import('./pages/Support'));
const HowItWorks = lazy(() => import('./pages/HowItWorks'));
const Messages = lazy(() => import('./pages/Messages'));

function App() {
  const { currentRoute, navigate } = useRouter();
  const { user, loading, redirectPath, clearRedirectPath } = useAuth();

  const redirectHandledRef = useRef(false);

  useEffect(() => {
    if (redirectPath && !redirectHandledRef.current) {
      redirectHandledRef.current = true;
      navigate(redirectPath);
      clearRedirectPath();
      setTimeout(() => {
        redirectHandledRef.current = false;
      }, 100);
    }
       
  }, [redirectPath]);

  const renderPage = () => {

    if (loading || redirectPath) {
      return (
        <div className="min-h-screen flex items-center justify-center">
          <div className="text-center">
            <div className="w-12 h-12 rounded-full border-4 border-gray-200 border-t-green-600 animate-spin mx-auto mb-4"></div>
            <p className="text-gray-600">Loading...</p>
          </div>
        </div>
      );
    }

    const getUserRole = () => {
      if (user?.role) return user.role;
      try {
        const userData = JSON.parse(localStorage.getItem('userData') || '{}');
        return userData.role;
      } catch {
        return null;
      }
    };

    const currentUserRole = getUserRole();
    const routePath = typeof currentRoute === 'string' ? (currentRoute.split(/[?#]/)[0] || '/') : '/';
    const verificationStatus = localStorage.getItem('verificationStatus') || user?.kycStatus;
    const publicRoutes = [
      '/auth/login', '/auth/register', '/auth/google/callback', '/auth/github/callback',
      '/', '/about', '/contact', '/privacy', '/terms', '/refund', '/pricing', '/support',
      '/how-it-works', '/pipeline', '/live-pipeline', '/marketplace'
    ];
    const isPublicRoute = publicRoutes.includes(routePath);
    
    if (user && user.role !== 'admin' && verificationStatus !== 'verified' && !isPublicRoute) {
      const isExistingKYCUser = !!(user?.kycSubmittedAt || (user?.kycDocuments && Object.keys(user.kycDocuments).length > 0));
      
      if (verificationStatus === 'not_submitted' && !isExistingKYCUser && currentRoute !== '/pending-verification' && currentRoute !== '/verification/progress' && currentRoute !== '/buyer/verification' && currentRoute !== '/profile' && currentRoute !== '/auth/logout') {
        return <PendingVerification />;
      }
      if (verificationStatus === 'not_submitted' && isExistingKYCUser && currentRoute !== '/verification/progress' && currentRoute !== '/buyer/verification' && currentRoute !== '/profile' && currentRoute !== '/auth/logout') {
        return currentUserRole === 'buyer' ? <BuyerVerification /> : <VerificationProgress />;
      }
      if ((verificationStatus === 'pending' || verificationStatus === 'rejected') && currentRoute !== '/verification/progress' && currentRoute !== '/buyer/verification' && currentRoute !== '/profile' && currentRoute !== '/auth/logout') {
        return currentUserRole === 'buyer' ? <BuyerVerification /> : <VerificationProgress />;
      }
    }

    if (user && user.role !== 'admin' && user.kycResultSeen === false && !isPublicRoute) {
      const kycResultRoutes = ['/kyc-congrats', '/kyc-sorry', '/verification/progress', '/buyer/verification', '/profile', '/auth/logout'];
      if (!kycResultRoutes.includes(currentRoute)) {
        if (user.kycStatus === 'verified') {
          return <KYCCongrats />;
        }
        if (user.kycStatus === 'rejected') {
          return <KYCSorry />;
        }
      }
    }

    switch (routePath) {
      case '':
      case '/':
        return <Home />;
      case '/pipeline':
      case '/live-pipeline':
        return <Pipeline />;
      case '/marketplace':
        return <Marketplace />;
      case '/create-crop':
        return currentUserRole === 'farmer' ? <CreateCrop /> : <Home />;
      case '/about':
        return <About />;
      case '/contact':
        return <Contact />;
      case '/start-shopping':
        return <StartShopping />;
      case '/join-farmer':
        return <JoinAsFarmer />;
      case '/cart':
        return <ShoppingCart />;
      case '/checkout':
        return user ? <Checkout /> : <Login />;
      case '/order-confirmation':
        return <OrderConfirmation />;
      case '/wishlist':
        return <Wishlist />;
      case '/orders':
        return user ? <OrderTracking /> : <Login />;
      case '/search':
        return <SearchResults />;
      case '/compare':
        return <ProductComparison />;
      case '/profile':
        return <UserProfile />;
      case '/auth/login':
        return <Login />;
      case '/auth/register':
        return <Register />;
      case '/pending-verification':
        return <PendingVerification />;
      case '/verification/progress':
        return user ? <VerificationProgress /> : <Home />;
      case '/kyc-congrats':
        return user ? <KYCCongrats /> : <Home />;
      case '/kyc-sorry':
        return user ? <KYCSorry /> : <Home />;
      case '/farmer/dashboard':
      case '/farmer/negotiations':
      case '/farmer/inventory':
        return currentUserRole === 'farmer' ? <FarmerDashboard /> : <Home />;
      case '/farmer/orders':
        return currentUserRole === 'farmer' ? <FarmerDashboard /> : <Home />;
      case '/farmer/verification':
        return currentUserRole === 'farmer' ? <FarmerVerification /> : <Home />;
      case '/buyer/dashboard':
        return currentUserRole === 'buyer' ? <BuyerDashboard /> : <Home />;
      case '/buyer/orders':
        return user ? <OrderTracking /> : <Login />;
      case '/buyer/verification':
        return currentUserRole === 'buyer' ? <BuyerVerification /> : <Home />;
      case '/admin/dashboard':
        return currentUserRole === 'admin' ? <AdminDashboardStats /> : <Home />;
      case '/admin/approvals':
        return currentUserRole === 'admin' ? <AdminApprovals /> : <Home />;
      case '/admin/management':
        return currentUserRole === 'admin' ? <AdminManagement /> : <Home />;
      case '/admin/users':
        return currentUserRole === 'admin' ? <AdminUsers /> : <Home />;
      case '/admin/crops':
        return currentUserRole === 'admin' ? <AdminCrops /> : <Home />;
      case '/admin/orders':
        return currentUserRole === 'admin' ? <AdminOrders /> : <Home />;
      case '/admin/profile':
        return currentUserRole === 'admin' ? <AdminProfile /> : <Home />;
      case '/admin/verification':
        return currentUserRole === 'admin' ? <AdminVerification /> : <Home />;
      case '/admin/documents':
        return currentUserRole === 'admin' ? <AdminDocuments /> : <Home />;
      case '/admin/queries':
        return currentUserRole === 'admin' ? <AdminQueries /> : <Home />;
      case '/admin/messages':
        return currentUserRole === 'admin' ? <AdminMessages /> : <Home />;
      case '/admin/notifications':
        return currentUserRole === 'admin' ? <AdminNotifications /> : <Home />;
      case '/privacy':
        return <Privacy />;
      case '/terms':
        return <Terms />;
      case '/refund':
        return <Refund />;
      case '/pricing':
        return <Pricing />;
      case '/support':
        return <Support />;
      case '/how-it-works':
        return <HowItWorks />;
      case '/messages':
        return user ? <Messages /> : <Login />;
      case '/verification':
        return currentUserRole === 'buyer' ? <BuyerVerification /> : (user?.kycStatus === 'pending' || user?.kycSubmittedAt ? <VerificationProgress /> : <FarmerVerification />);
      case '/unauthorized':
      case '/forbidden':
        return (
          <div className="min-h-[70vh] flex items-center justify-center px-4 py-16 bg-[#FBF8F3]">
            <div className="max-w-md w-full bg-white p-8 rounded-3xl border border-stone-200 shadow-xl text-center">
              <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto mb-4 text-2xl font-bold">
                ⚠️
              </div>
              <h2 className="font-serif-display text-2xl font-bold text-[#132E20] mb-2">Access Restricted</h2>
              <p className="text-stone-600 text-sm mb-6">You do not have permission to access this resource or page.</p>
              <div className="flex gap-3 justify-center">
                <button
                  onClick={() => navigate('/marketplace')}
                  className="px-5 py-2.5 bg-[#132E20] text-white text-sm font-bold rounded-xl hover:bg-[#1B3B2B] transition cursor-pointer"
                >
                  Explore Marketplace
                </button>
                <button
                  onClick={() => navigate('/')}
                  className="px-5 py-2.5 bg-stone-100 text-stone-700 text-sm font-bold rounded-xl hover:bg-stone-200 transition cursor-pointer"
                >
                  Home
                </button>
              </div>
            </div>
          </div>
        );
      default:
        break;
    }

    if (routePath.startsWith('/order/') || routePath.startsWith('/buyer/orders/') || routePath.startsWith('/farmer/orders/')) {
      return user ? <OrderDetails /> : <Login />;
    }
    if (routePath.startsWith('/crop/')) {
      return <CropDetail />;
    }
    if (routePath.startsWith('/edit-crop/')) {
      return currentUserRole === 'farmer' ? <EditCrop /> : <Home />;
    }
    if (routePath.startsWith('/farmer/crops/')) {
      return currentUserRole === 'farmer' ? <EditCrop /> : <CropDetail />;
    }
    if (routePath.startsWith('/farmer/')) {
      return <FarmerProfile />;
    }

    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-16 bg-[#FBF8F3]">
        <div className="max-w-md w-full bg-white p-8 rounded-3xl border border-stone-200 shadow-xl text-center">
          <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-[#132E20] flex items-center justify-center mx-auto mb-4 text-2xl font-bold">
            404
          </div>
          <h2 className="font-serif-display text-2xl font-bold text-[#132E20] mb-2">Page Not Found</h2>
          <p className="text-stone-600 text-sm mb-6">
            The page <code className="px-1.5 py-0.5 bg-stone-100 rounded text-xs">{routePath}</code> could not be found.
          </p>
          <div className="flex gap-3 justify-center">
            <button
              onClick={() => navigate('/marketplace')}
              className="px-5 py-2.5 bg-[#132E20] text-white text-sm font-bold rounded-xl hover:bg-[#1B3B2B] transition cursor-pointer"
            >
              Browse Marketplace
            </button>
            <button
              onClick={() => navigate('/')}
              className="px-5 py-2.5 bg-stone-100 text-stone-700 text-sm font-bold rounded-xl hover:bg-stone-200 transition cursor-pointer"
            >
              Return Home
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <CartProvider>
      <WishlistProvider>
        <ToastProvider>
          <NotificationProvider>
            <ChatProvider>
            <RecentlyViewedProvider>
              <RealtimeProvider>
                <ErrorBoundary>
                  <GlobalPageLoader />
                  <NetworkStatusBanner />
                  <div className="min-h-screen bg-white flex flex-col">
                    <Navbar />
                    <main className="flex-1">
                      <Suspense fallback={<div className="min-h-screen"><PageLoader message="Loading FarmDirect..." /></div>}>
                        <ErrorBoundary resetKey={currentRoute} key={currentRoute}>
                          {renderPage()}
                        </ErrorBoundary>
                      </Suspense>
                    </main>
                    <Footer />
                    <AgriBotWidget />
                  </div>
                </ErrorBoundary>
              </RealtimeProvider>

            </RecentlyViewedProvider>
            </ChatProvider>
          </NotificationProvider>
        </ToastProvider>
      </WishlistProvider>
    </CartProvider>
  );
}

export default App;
