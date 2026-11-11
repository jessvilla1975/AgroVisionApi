import AppShell from './app/AppShell';
import ImageLightbox from './shared/ui/ImageLightbox';
import Dashboard from './features/dashboard/components/Dashboard';
import DetectionView from './features/detection/components/DetectionView';
import LoginPage from './features/auth/components/LoginPage';
import { useAuth } from './features/auth/hooks/useAuth';
import PreprocessingView from './features/preprocessing/components/PreprocessingView';
import ProjectsView from './features/projects/components/ProjectsView';
import CustomTrainingView from './features/customTraining/components/CustomTrainingView';
import ModelResultsView from './features/modelResults/components/ModelResultsView';
import TrainingProgressView from './features/modelResults/components/TrainingProgressView';
import { useWorkspaceSession } from './app/useWorkspaceSession';
import './App.css';

export default function App() {
  const { user, form, setForm, error, isLoggingIn, handleLogin, handleLogout } = useAuth();
  const session = useWorkspaceSession();

  if (!user) {
    return (
      <LoginPage
        form={form}
        onChange={setForm}
        error={error}
        isLoggingIn={isLoggingIn}
        onSubmit={handleLogin}
      />
    );
  }

  return (
    <>
      <AppShell
        connected={session.connected}
        username={user.username}
        activeView={session.activeView}
        onNavigate={session.setActiveView}
        onLogout={handleLogout}
      >
        {session.activeView === 'dashboard' && (
          <Dashboard
            onNavigate={session.setActiveView}
            onProjectSelect={session.handleProjectSelect}
          />
        )}
        {session.activeView === 'proyectos' && (
          <ProjectsView
            project={session.project}
            onProjectSelect={session.handleProjectSelect}
            sidebarOpen={session.sidebarOpen}
            onToggleSidebar={() => session.setSidebarOpen((value) => !value)}
            onUpload={session.handleOrthophotoUpload}
            uploadProgress={session.uploadProgress}
            uploadStatus={session.orthophotoUploadStatus}
            placingOrthophoto={session.placingOrthophoto}
            onOrthophotoPlaced={session.finishOrthophotoPlacement}
            orthophotoBounds={session.orthophotoBounds}
            orthophotoPreviewUrl={session.orthophotoPreviewUrl}
            overlayError={session.overlayError}
          />
        )}
        {session.activeView === 'preprocesamiento' && (
          <PreprocessingView
            project={session.project}
            onProjectSelect={session.handleProjectSelect}
            sidebarOpen={session.sidebarOpen}
            onToggleSidebar={() => session.setSidebarOpen((value) => !value)}
            onImageClick={(src, title, downloadName) => session.setLightbox({ src, title, downloadName })}
            polygonsRefresh={session.polygonsRefresh}
            preprocessRefresh={session.preprocessRefresh}
            preprocessProgress={session.preprocessProgress}
            preprocessStatus={session.preprocessStatus}
            preprocessMessage={session.preprocessMessage}
            preprocessTiles={session.preprocessTiles}
            preprocessCacheKey={session.preprocessCacheKey}
            onTilesUpdate={session.setPreprocessTiles}
            onResetPreprocess={session.resetPreprocess}
          />
        )}
        {session.activeView === 'deteccion_modelo' && (
          <DetectionView
            project={session.project}
            onProjectSelect={session.handleProjectSelect}
            sidebarOpen={session.sidebarOpen}
            onToggleSidebar={() => session.setSidebarOpen((value) => !value)}
            refreshTrigger={session.polygonsRefresh}
            onImageClick={(src, title, downloadName) => session.setLightbox({ src, title, downloadName })}
            orthophotoBounds={session.orthophotoBounds}
          />
        )}
        {session.activeView === 'entrenar_modelo' && (
          <CustomTrainingView
            trainingEvent={session.customTrainingEvent}
            onNavigate={session.setActiveView}
          />
        )}
        {session.activeView === 'resultados_modelos' && <ModelResultsView />}
        {session.activeView === 'evolucion_modelos' && <TrainingProgressView />}
      </AppShell>
      {session.lightbox && (
        <ImageLightbox
          src={session.lightbox.src}
          title={session.lightbox.title}
          downloadName={session.lightbox.downloadName}
          onClose={() => session.setLightbox(null)}
        />
      )}
    </>
  );
}
