import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ErrorBoundary from './components/ErrorBoundary';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import Home from './pages/Home';
import Login from './pages/Login';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Register from './pages/Register';
import AthleteProfile from './pages/AthleteProfile';
import AthleteDashboard from './pages/AthleteDashboard';
import UploadVideo from './pages/UploadVideo';
import ScoutDashboard from './pages/ScoutDashboard';
import SearchAthletes from './pages/SearchAthletes';
import ClubPlans from './pages/ClubPlans';
import ExclusivePlatform from './pages/ExclusivePlatform';
import ExclusiveClubSetup from './pages/ExclusiveClubSetup';
import ExclusiveClubPublic from './pages/ExclusiveClubPublic';
import SubscriptionPayment from './pages/SubscriptionPayment';
import AdminDashboard from './pages/AdminDashboard';
import ClubSponsorInbox from './pages/ClubSponsorInbox';
import Contact from './pages/Contact';
import IndependentSponsor from './pages/IndependentSponsor';
import AdminIndependentSponsors from './pages/AdminIndependentSponsors';
import CarouselBanner from './components/CarouselBanner';
import PrivateRoute from './components/PrivateRoute';
import FootballAssistant from './components/FootballAssistant';

console.log('✅ App.jsx carregado com sucesso');

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <div className="min-h-screen flex flex-col">
            <Navbar />
            <CarouselBanner />
            <main className="flex-grow">
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/login" element={<Login />} />
                <Route path="/esqueci-senha" element={<ForgotPassword />} />
                <Route path="/redefinir-senha" element={<ResetPassword />} />
                <Route path="/register" element={<Register />} />
                <Route path="/atleta/:id" element={<AthleteProfile />} />
                <Route path="/buscar" element={<SearchAthletes />} />
                <Route path="/planos" element={<ClubPlans />} />
                <Route path="/plataforma-exclusiva" element={<ExclusivePlatform />} />
                <Route path="/clube/configuracao" element={<PrivateRoute allowedTypes={['club']}><ExclusiveClubSetup /></PrivateRoute>} />
                <Route path="/clube/:slug" element={<ExclusiveClubPublic />} />
                <Route path="/contato" element={<Contact />} />
                <Route path="/patrocinador" element={<IndependentSponsor />} />
                <Route path="/pagamento" element={
                  <PrivateRoute allowedTypes={['scout', 'club']}>
                    <SubscriptionPayment />
                  </PrivateRoute>
                } />
                <Route path="/dashboard" element={
                  <PrivateRoute allowedTypes={['athlete']}>
                    <AthleteDashboard />
                  </PrivateRoute>
                } />
                <Route path="/upload" element={
                  <PrivateRoute allowedTypes={['athlete']}>
                    <UploadVideo />
                  </PrivateRoute>
                } />
                <Route path="/clube/patrocinio" element={
                  <PrivateRoute allowedTypes={['club']}><ClubSponsorInbox /></PrivateRoute>
                } />
                <Route path="/scout" element={
                  <PrivateRoute allowedTypes={['scout', 'club']}>
                    <ScoutDashboard />
                  </PrivateRoute>
                } />
                <Route path="/admin" element={
                  <PrivateRoute allowedTypes={['admin']}>
                    <AdminDashboard />
                  </PrivateRoute>
                } />
                <Route path="/admin/patrocinadores" element={<PrivateRoute allowedTypes={['admin']}><AdminIndependentSponsors /></PrivateRoute>} />
              </Routes>
            </main>
            <CarouselBanner />
            <Footer />
          </div>
          <FootballAssistant />
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
