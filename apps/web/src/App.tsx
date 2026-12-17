import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { BrowserRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { ToastContainer } from './components/ui/ToastContainer';
import { ApprovalRejectedPage } from './pages/ApprovalRejectedPage';
import { CreateRoomPage } from './pages/CreateRoomPage';
import { ErrorRecoveryPage } from './pages/ErrorRecoveryPage';
import { JoinRoomPage } from './pages/JoinRoomPage';
import { LandingPage } from './pages/LandingPage';
import { RoomClosedPage } from './pages/RoomClosedPage';
import { RoomPage } from './pages/RoomPage';
import { WaitingApprovalPage } from './pages/WaitingApprovalPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function CapacitorLifecycle() {
  const navigate = useNavigate();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    StatusBar.setBackgroundColor({ color: '#111318' }).catch(() => {});

    const listenerPromise = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack) {
        navigate(-1);
      } else {
        CapacitorApp.exitApp();
      }
    });

    return () => {
      listenerPromise.then((h) => h.remove()).catch(() => {});
    };
  }, [navigate]);

  return null;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <CapacitorLifecycle />
        <ToastContainer />
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/create" element={<CreateRoomPage />} />
          <Route path="/join" element={<JoinRoomPage />} />
          <Route path="/waiting" element={<WaitingApprovalPage />} />
          <Route path="/rejected" element={<ApprovalRejectedPage />} />
          <Route path="/room/:id" element={<RoomPage />} />
          <Route path="/closed" element={<RoomClosedPage />} />
          <Route path="/error" element={<ErrorRecoveryPage />} />
          <Route
            path="*"
            element={
              <ErrorRecoveryPage
                title="Page Not Found"
                message="The page you requested does not exist."
              />
            }
          />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
