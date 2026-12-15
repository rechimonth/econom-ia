import React, { useEffect, useState } from 'react';
import Navbar from './components/layout/Navbar';
import { ToastProvider } from './components/feedback/ToastProvider';
import CopilotWidget from './features/ai-advisor/CopilotWidget';
import ChatCopilot from './features/ai-advisor/ChatCopilot';
import EconomicTwin from './features/ai-advisor/EconomicTwin';
import InflationCalculator from './features/transactions/InflationCalculator';
import PriceComparator from './features/transactions/PriceComparator';
import TicketScanner from './features/transactions/TicketScanner';
import CommunityWaze from './features/transactions/CommunityWaze';
import SmartShoppingList from './features/transactions/SmartShoppingList';
import TransactionManager from './features/transactions/TransactionManager';
import EconomicMap from './features/dashboard/EconomicMap';
import ExecutiveDossier from './features/dashboard/ExecutiveDossier';
import NeighborhoodIndex from './features/dashboard/NeighborhoodIndex';
import RetireeModeView from './features/dashboard/RetireeModeView';
import UserProfileModal from './components/ui/UserProfileModal';

import { PRODUCTS_CATALOG, INFLATION_BENCHMARK } from './data/mockData';
import {
  getFinancialProfile,
  saveFinancialProfile,
  getLegacyFinancialProfileImportPreview,
  importLegacyFinancialProfile,
} from './services/financial/financialData';
import BudgetManager from './features/budgets/BudgetManager';
import FinancialGoals from './features/budgets/FinancialGoals';
import { getSupabaseClient } from './services/supabase/client';
import { Bot } from 'lucide-react';

const EMPTY_PROFILE = {
  name: 'Usuario',
  email: '',
  provincia: '',
  ciudad: '',
  barrio: '',
  integrantesHogar: 1,
  hijos: 0,
  sueldoNeto: 0,
  ingresosExtra: 0,
  alquiler: 0,
  expensasServicios: 0,
  vehiculoGasto: 0,
  educacionSalud: 0,
  tarjetaCreditoPromedio: 0,
  gastosFijosTotal: 0,
  gastoSupermercadoMensual: 0,
};

export default function App() {
  const [activeTab, setActiveTab] = useState('lista');
  const [isMobileFrame, setIsMobileFrame] = useState(false);
  const [isRetireeMode, setIsRetireeMode] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [chatPrompt, setChatPrompt] = useState('');

  const [userProfile, setUserProfile] = useState(EMPTY_PROFILE);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState('');
  const [recentTickets, setRecentTickets] = useState([]);
  const [legacyProfilePreview, setLegacyProfilePreview] = useState(null);
  const [legacyProfileImporting, setLegacyProfileImporting] = useState(false);
  const [legacyProfileImportError, setLegacyProfileImportError] = useState('');

  const loadProfile = async () => {
    setProfileLoading(true);
    setProfileError('');
    try {
      const profile = await getFinancialProfile();
      setUserProfile({ ...EMPTY_PROFILE, ...profile });
    } catch (error) {
      console.error('[profile] Unable to load the authenticated profile:', error);
      setProfileError(error.message || 'No se pudo cargar tu perfil.');
    } finally {
      setProfileLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    getFinancialProfile()
      .then((profile) => {
        if (active) setUserProfile({ ...EMPTY_PROFILE, ...profile });
      })
      .catch((error) => {
        console.error('[profile] Unable to load the authenticated profile:', error);
        if (active) setProfileError(error.message || 'No se pudo cargar tu perfil.');
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    getLegacyFinancialProfileImportPreview()
      .then((preview) => {
        if (active) setLegacyProfilePreview(preview);
      })
      .catch((error) => {
        console.warn('[profile] Legacy profile import preview unavailable:', error);
      });
    return () => { active = false; };
  }, []);

  const handleLegacyProfileImport = async () => {
    if (!legacyProfilePreview?.profile || legacyProfileImporting) return;
    setLegacyProfileImporting(true);
    setLegacyProfileImportError('');
    try {
      const imported = await importLegacyFinancialProfile(legacyProfilePreview.profile);
      setUserProfile({ ...EMPTY_PROFILE, ...imported });
      setLegacyProfilePreview({
        profile: null,
        blockedByOtherUser: false,
        alreadyImported: true,
      });
    } catch (error) {
      setLegacyProfileImportError(error.message || 'No se pudo importar el perfil antiguo.');
    } finally {
      setLegacyProfileImporting(false);
    }
  };

  const handleAskCopilot = (promptText) => {
    setChatPrompt(promptText);
    setActiveTab('chat');
  };

  const handleAddScannedTicket = (ticket) => {
    setRecentTickets((previousTickets) => [ticket, ...previousTickets]);
  };

  const handleSaveProfile = async (updatedProfile) => {
    const savedProfile = await saveFinancialProfile(updatedProfile);
    setUserProfile({ ...EMPTY_PROFILE, ...savedProfile });
    return savedProfile;
  };

  const handleSignOut = async () => {
    const { error } = await getSupabaseClient().auth.signOut();
    if (error) {
      console.error('[auth] Sign out failed:', error);
    }
  };

  if (profileLoading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-emerald-400" />
          <p className="mt-4 text-sm">Cargando tu perfil financiero…</p>
        </div>
      </div>
    );
  }

  if (profileError) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-rose-500/30 bg-slate-900 p-6 text-center">
          <h1 className="text-lg font-bold text-white">No pudimos cargar tu perfil</h1>
          <p className="mt-2 text-sm text-slate-400">{profileError}</p>
          <button type="button" onClick={loadProfile} className="mt-5 rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-bold text-slate-950">
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  return (
    <ToastProvider>
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col selection:bg-sky-500/30 selection:text-sky-200">
        <Navbar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          userProfile={userProfile}
          onOpenProfile={() => setIsProfileOpen(true)}
          onSignOut={handleSignOut}
          isMobileFrame={isMobileFrame}
          setIsMobileFrame={setIsMobileFrame}
          isRetireeMode={isRetireeMode}
          setIsRetireeMode={setIsRetireeMode}
        />

        <main className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-6 flex flex-col justify-start">
          {legacyProfilePreview?.blockedByOtherUser && (
            <div role="status" className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
              El perfil antiguo guardado en este navegador está asociado a otra cuenta. No se importará en esta sesión.
            </div>
          )}
          {legacyProfilePreview?.profile && !legacyProfilePreview.blockedByOtherUser && (
            <div className="mb-4 rounded-xl border border-sky-500/30 bg-sky-500/10 p-4 text-sm text-sky-100">
              <p className="font-bold">Encontramos tu perfil financiero antiguo en este navegador.</p>
              <p className="mt-1 text-xs text-sky-100/80">Podés copiarlo a tu cuenta. La importación sólo se permite si el perfil en la nube sigue vacío; si ya contiene datos, no se sobrescribe. La copia local no se elimina.</p>
              {legacyProfileImportError && <p role="alert" className="mt-2 text-xs text-rose-200">{legacyProfileImportError}</p>}
              <button type="button" onClick={handleLegacyProfileImport} disabled={legacyProfileImporting} className="mt-3 rounded-lg bg-sky-400 px-3 py-2 text-xs font-bold text-slate-950 disabled:opacity-60">
                {legacyProfileImporting ? 'Importando perfil…' : 'Importar perfil financiero antiguo'}
              </button>
            </div>
          )}
          {isMobileFrame ? (
            <div className="mx-auto w-full max-w-[420px] rounded-[36px] p-3 bg-gradient-to-b from-slate-800 via-slate-900 to-slate-950 border-4 border-slate-700 shadow-2xl shadow-sky-950/40 relative overflow-hidden my-2">
              <div className="flex justify-center mb-2">
                <div className="w-20 h-4 bg-slate-950 rounded-full flex items-center justify-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-slate-800" />
                  <div className="w-8 h-1 rounded-full bg-slate-800" />
                </div>
              </div>
              <div className="rounded-[26px] bg-slate-950 min-h-[640px] max-h-[750px] overflow-y-auto no-scrollbar p-3.5 border border-slate-850">
                {renderTabContent()}
              </div>
              <div className="flex justify-center mt-2 py-1">
                <div className="w-28 h-1 rounded-full bg-slate-600/70" />
              </div>
            </div>
          ) : (
            <div className="w-full">{renderTabContent()}</div>
          )}
        </main>

        <footer className="border-t border-slate-900 bg-slate-950/80 py-4 px-4 text-center text-xs text-slate-500">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-slate-300">ECONOM-IA</span>
              <span>🇦🇷 El copiloto económico inteligente para Argentina</span>
            </div>
            <div className="flex items-center gap-3">
              <span>Monte Chingolo • Lanús • Conurbano • CABA</span>
              <button onClick={() => setIsProfileOpen(true)} className="text-sky-400 hover:text-sky-300 underline">
                Configurar perfil
              </button>
            </div>
          </div>
        </footer>

        <UserProfileModal
          isOpen={isProfileOpen}
          onClose={() => setIsProfileOpen(false)}
          userProfile={userProfile}
          onSaveProfile={handleSaveProfile}
        />

        {activeTab !== 'chat' && (
          <div className="fixed bottom-5 right-5 z-40">
            <button
              onClick={() => {
                setChatPrompt('');
                setActiveTab('chat');
              }}
              className="group flex items-center gap-2 px-3.5 py-3 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 hover:from-sky-400 hover:to-cyan-400 text-slate-950 font-bold text-xs shadow-xl shadow-sky-500/30 active:scale-95 transition-all"
              title="Abrir Chat Copiloto IA"
            >
              <Bot className="w-5 h-5 group-hover:rotate-12 transition-transform" />
              <span className="hidden sm:inline">Copiloto IA</span>
              <span className="w-2 h-2 rounded-full bg-slate-950 animate-ping" />
            </button>
          </div>
        )}
      </div>
    </ToastProvider>
  );

  function renderTabContent() {
    switch (activeTab) {
      case 'lista':
        return <SmartShoppingList isRetireeMode={isRetireeMode} />;
      case 'movimientos':
        return <TransactionManager />;
      case 'presupuestos':
        return <BudgetManager />;
      case 'metas':
        return <FinancialGoals />;
      case 'radar_ieb':
        return <NeighborhoodIndex isRetireeMode={isRetireeMode} />;
      case 'jubilado':
        return <RetireeModeView />;
      case 'copiloto':
        return <CopilotWidget userProfile={userProfile} setActiveTab={setActiveTab} onAskCopilot={handleAskCopilot} recentTickets={recentTickets} />;
      case 'gemelo':
        return <EconomicTwin userProfile={userProfile} onAskCopilot={handleAskCopilot} setActiveTab={setActiveTab} />;
      case 'chat':
        return (
          <ChatCopilot
            userProfile={userProfile}
            productsCatalog={PRODUCTS_CATALOG}
            recentTickets={recentTickets}
            inflationData={INFLATION_BENCHMARK}
            initialPrompt={chatPrompt}
            onPromptConsumed={() => setChatPrompt('')}
          />
        );
      case 'inflacion':
        return <InflationCalculator userProfile={userProfile} onAskCopilot={handleAskCopilot} setActiveTab={setActiveTab} />;
      case 'precios':
        return <PriceComparator onAskCopilot={handleAskCopilot} setActiveTab={setActiveTab} />;
      case 'tickets':
        return <TicketScanner onAddTicket={handleAddScannedTicket} onAskCopilot={handleAskCopilot} setActiveTab={setActiveTab} />;
      case 'comunidad':
        return <CommunityWaze userProfile={userProfile} onAskCopilot={handleAskCopilot} setActiveTab={setActiveTab} />;
      case 'mapa':
        return <EconomicMap userProfile={userProfile} onAskCopilot={handleAskCopilot} setActiveTab={setActiveTab} />;
      case 'dossier':
        return <ExecutiveDossier />;
      default:
        return null;
    }
  }
}
