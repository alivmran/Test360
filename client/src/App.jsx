import React, { useState, useEffect, useCallback } from 'react';
import { SimplifiedHeader } from './modules/layout/SimplifiedHeader';
import { View1Scorecard } from './modules/scorecard/View1Scorecard';
import { View2AstGraph } from './modules/ast-graph/View2AstGraph';
import { View3TestSpec } from './modules/test-spec/View3TestSpec';
import { View4Sandbox } from './modules/sandbox/View4Sandbox';
import { View5MutationLoad } from './modules/mutation-load/View5MutationLoad';
import { View6DiagnosticsFix } from './modules/diagnostics-fix/View6DiagnosticsFix';
import { RepositoriesView } from './modules/repositories/RepositoriesView';
import { ProfileAuthView } from './modules/profile/ProfileAuthView';
import { LandingPage } from './modules/landing/LandingPage';
import { AuthPage } from './modules/auth/AuthPage';

import { apiClient } from './shared/api/apiClient';

const AUTH_TOKEN_KEY = 'test360_auth_token';
const AUTH_USER_KEY = 'test360_auth_user';
const LAST_REPO_KEY = 'test360_last_repo';

const resolveInitialPublicView = () => {
  const path = window.location.pathname.toLowerCase();
  if (path === '/login') return 'login';
  if (path === '/register') return 'register';
  return 'landing';
};

export const App = () => {
  const [currentTab, setCurrentTab] = useState('overview');
  const [selectedRepo, setSelectedRepo] = useState(() => localStorage.getItem(LAST_REPO_KEY) || '');
  const [selectedPrNumber, setSelectedPrNumber] = useState(null);
  const [isRerunning, setIsRerunning] = useState(false);
  const [openAddRepoNonce, setOpenAddRepoNonce] = useState(0);

  // Authenticated session state (optimistically restored from localStorage so reloads never flash login)
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const token = localStorage.getItem(AUTH_TOKEN_KEY);
      const raw = localStorage.getItem(AUTH_USER_KEY);
      return token && raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [isCheckingAuth, setIsCheckingAuth] = useState(() => {
    return Boolean(localStorage.getItem(AUTH_TOKEN_KEY)) && !localStorage.getItem(AUTH_USER_KEY);
  });
  const [publicView, setPublicView] = useState(resolveInitialPublicView);

  // Dynamic MongoDB state (Zero hardcoded mock fallbacks)
  const [repositories, setRepositories] = useState([]);
  const [prScorecard, setPrScorecard] = useState(null);
  const [historicalRuns, setHistoricalRuns] = useState([]);
  const [executionLogs, setExecutionLogs] = useState([]);
  const [sandboxTelemetry, setSandboxTelemetry] = useState(null);
  const [mutationReport, setMutationReport] = useState({ summary: {}, mutants: [], autocannonMetrics: [] });
  const [defectTriage, setDefectTriage] = useState(null);
  const [defectList, setDefectList] = useState([]);
  const [astNodes, setAstNodes] = useState([]);
  const [astEdges, setAstEdges] = useState([]);
  const [testCases, setTestCases] = useState([]);
  const [templates, setTemplates] = useState(null);
  const [rawJsonMatrix, setRawJsonMatrix] = useState(null);

  const navigatePublicView = useCallback((view) => {
    setPublicView(view);
    const targetPath = view === 'landing' ? '/' : `/${view}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Keep public view synchronized with browser Back/Forward navigation
  useEffect(() => {
    const handlePopState = () => {
      setPublicView(resolveInitialPublicView());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // 1. Restore & verify session safely (only clear token on explicit 401, NOT on transient restart/network errors)
  const restoreSession = useCallback(async () => {
    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    if (!token) {
      localStorage.removeItem(AUTH_USER_KEY);
      setCurrentUser(null);
      setIsCheckingAuth(false);
      return;
    }

    const tryVerify = async () => {
      const res = await apiClient.getMe(token);
      if (res?.user) {
        localStorage.setItem(AUTH_USER_KEY, JSON.stringify(res.user));
        setCurrentUser(res.user);
        return true;
      }
      return false;
    };

    try {
      await tryVerify();
    } catch (err) {
      if (err?.status === 401) {
        localStorage.removeItem(AUTH_TOKEN_KEY);
        localStorage.removeItem(AUTH_USER_KEY);
        setCurrentUser(null);
      } else {
        // Backend may be mid-restart: retry once after 900ms without wiping valid token
        await new Promise((r) => setTimeout(r, 900));
        try {
          await tryVerify();
        } catch (retryErr) {
          if (retryErr?.status === 401) {
            localStorage.removeItem(AUTH_TOKEN_KEY);
            localStorage.removeItem(AUTH_USER_KEY);
            setCurrentUser(null);
          }
        }
      }
    } finally {
      setIsCheckingAuth(false);
    }
  }, []);

  // 2. Fetch dynamic repositories and PR data from MongoDB
  const loadData = useCallback(async () => {
    if (!currentUser) return;
    try {
      const repoRes = await apiClient.getRepositories().catch(() => null);
      const repoList = repoRes?.repositories || [];
      setRepositories(repoList);

      let activeRepo = selectedRepo;
      if (repoList.length > 0 && !repoList.some((r) => r.fullName === activeRepo)) {
        const stored = localStorage.getItem(LAST_REPO_KEY);
        activeRepo =
          stored && repoList.some((r) => r.fullName === stored)
            ? stored
            : repoList[0].fullName;
        setSelectedRepo(activeRepo);
        localStorage.setItem(LAST_REPO_KEY, activeRepo);
      }

      if (!activeRepo) return;

      const prRes = await apiClient
        .getPullRequestRun(activeRepo, selectedPrNumber)
        .catch(() => null);
      setPrScorecard(prRes?.run || null);

      const prNum = prRes?.run?.prNumber || selectedPrNumber;

      const [histRes, sandboxRes, mutRes, diagRes, astRes, specRes] = await Promise.all([
        apiClient.getHistoricalRuns(activeRepo).catch(() => null),
        apiClient.getSandboxTelemetry(activeRepo, prNum).catch(() => null),
        apiClient.getMutationReport(activeRepo, prNum).catch(() => null),
        apiClient.getDefectTriage(activeRepo, prNum).catch(() => null),
        apiClient.getAstCallGraph(activeRepo).catch(() => null),
        apiClient.getTestSpecMatrix(activeRepo, selectedPrNumber).catch(() => null),
      ]);

      setHistoricalRuns(histRes?.historicalRuns || []);
      setSandboxTelemetry(sandboxRes || null);
      setExecutionLogs(sandboxRes?.logs || []);
      setMutationReport(mutRes || { summary: {}, mutants: [], autocannonMetrics: [] });
      setDefectTriage(diagRes?.defect || null);
      setDefectList(diagRes?.defects || (diagRes?.defect ? [diagRes.defect] : []));
      setAstNodes(astRes?.nodes || []);
      setAstEdges(astRes?.edges || []);
      setTestCases(specRes?.testCases || []);
      setTemplates(specRes?.templates || null);
      setRawJsonMatrix(specRes?.rawJsonMatrix || null);
    } catch (err) {
      console.warn('[Test360 AI] API fetch fallback active:', err.message);
    }
  }, [currentUser, selectedRepo, selectedPrNumber]);

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAuthSuccess = ({ user, token }) => {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    }
    if (user) {
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
    }
    setCurrentUser(user);
    setCurrentTab('overview');
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
  };

  const handleSignOut = () => {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
    setCurrentUser(null);
    setCurrentTab('overview');
    navigatePublicView('landing');
  };

  const handleSelectRepo = (repoFullName) => {
    setSelectedRepo(repoFullName);
    localStorage.setItem(LAST_REPO_KEY, repoFullName);
    setSelectedPrNumber(null);
  };

  const handleOpenAddRepository = useCallback(() => {
    setCurrentTab('repositories');
    setOpenAddRepoNonce((n) => n + 1);
  }, []);

  const handleConsumeAddRepoSignal = useCallback(() => {
    setOpenAddRepoNonce(0);
  }, []);

  // Dynamic Repository CRUD Handlers
  const handleCreateRepo = async (repoData) => {
    const res = await apiClient.createRepository(repoData);
    if (res?.repository) {
      setRepositories((prev) => [res.repository, ...prev]);
      setSelectedRepo(res.repository.fullName);
      localStorage.setItem(LAST_REPO_KEY, res.repository.fullName);
      setSelectedPrNumber(null);
      await loadData();
    }
    return res;
  };

  const handleUpdateConfig = async (owner, repo, config) => {
    const res = await apiClient.updateRepositoryConfig(owner, repo, config);
    if (res?.repository) {
      setRepositories((prev) =>
        prev.map((r) => (r.fullName === res.repository.fullName ? res.repository : r))
      );
    }
    return res;
  };

  const handleScanRepo = async (owner, repo, localPath = null) => {
    const res = await apiClient.scanRepository(owner, repo, localPath);
    await loadData();
    return res;
  };

  const handleSynthesizeTests = async () => {
    const res = await apiClient.synthesizeTests(selectedRepo, prScorecard?.prNumber || 1, true);
    if (res?.testCases) setTestCases(res.testCases);
    if (res?.templates) setTemplates(res.templates);
    if (res?.rawJsonMatrix) setRawJsonMatrix(res.rawJsonMatrix);
    return res;
  };

  const handleExportTests = async () => {
    return await apiClient.exportTestsToDisk(selectedRepo, prScorecard?.prNumber || null);
  };

  const handleSimulatePr = async (payload) => {
    const res = await apiClient.simulatePrWebhook(payload);
    await loadData();
    return res;
  };

  const handleDeleteRepo = async (owner, repo) => {
    const fullName = `${owner}/${repo}`;
    await apiClient.deleteRepository(owner, repo);
    setRepositories((prev) => prev.filter((r) => r.fullName !== fullName));
    if (selectedRepo === fullName && repositories.length > 1) {
      const remaining = repositories.filter((r) => r.fullName !== fullName);
      if (remaining.length > 0) setSelectedRepo(remaining[0].fullName);
    }
  };

  // Real 3-Tier Execution (Unit + Supertest API + Autocannon Load)
  const handleRerunPipeline = async () => {
    if (!selectedRepo || isRerunning) return;
    setIsRerunning(true);
    try {
      const res = await apiClient.rerunPipeline({
        repository: selectedRepo,
        prNumber: prScorecard?.prNumber || 1,
        branch: prScorecard?.branch || 'main',
        author: currentUser?.githubUsername || currentUser?.name || 'developer',
      });
      if (res?.run) setPrScorecard(res.run);
      if (Array.isArray(res?.logs)) setExecutionLogs(res.logs);
      await loadData();
    } catch (err) {
      console.error('Error executing checks:', err);
    } finally {
      setIsRerunning(false);
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen w-screen bg-zinc-950 text-zinc-400 flex items-center justify-center font-mono text-xs">
        Verifying workspace session...
      </div>
    );
  }

  // Unauthenticated Public Flow: Landing Page or Login / Register Page
  if (!currentUser) {
    if (publicView === 'login' || publicView === 'register') {
      return (
        <AuthPage
          initialMode={publicView}
          onBackToLanding={() => navigatePublicView('landing')}
          onAuthSuccess={handleAuthSuccess}
        />
      );
    }

    return <LandingPage onNavigateAuth={navigatePublicView} />;
  }

  // Authenticated Workspace Dashboard
  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-zinc-950 text-zinc-50 font-sans">
      <SimplifiedHeader
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        selectedRepo={selectedRepo}
        onSelectRepo={handleSelectRepo}
        onAddRepository={handleOpenAddRepository}
        repositories={repositories}
        currentUser={currentUser}
        onRerunPipeline={handleRerunPipeline}
        isRerunning={isRerunning}
        activePr={prScorecard}
        onSignOut={handleSignOut}
      />

      <main className={`flex-1 ${['ast-graph', 'sandbox', 'diagnostics-fix'].includes(currentTab) ? 'overflow-hidden flex flex-col' : 'overflow-y-auto'} bg-zinc-950`}>
        {currentTab === 'overview' && (
          <View1Scorecard
            scorecard={prScorecard}
            historicalRuns={historicalRuns}
            executionLogs={executionLogs}
            selectedPrNumber={selectedPrNumber}
            onSelectPrNumber={setSelectedPrNumber}
            onNavigateToStage={setCurrentTab}
            onRerunPipeline={handleRerunPipeline}
            isRerunning={isRerunning}
          />
        )}

        {currentTab === 'ast-graph' && (
          <View2AstGraph nodesData={astNodes} edgesData={astEdges} />
        )}

        {currentTab === 'test-spec' && (
          <View3TestSpec
            repository={selectedRepo}
            testCases={testCases}
            templates={templates}
            rawJsonMatrix={rawJsonMatrix}
            onSynthesize={handleSynthesizeTests}
            onRunTests={handleRerunPipeline}
            isRunningTests={isRerunning}
            onNavigateToOverview={() => setCurrentTab('overview')}
            onExport={handleExportTests}
          />
        )}

        {currentTab === 'sandbox' && (
          <View4Sandbox
            logs={executionLogs}
            scorecard={prScorecard}
            selfHealingSteps={sandboxTelemetry?.selfHealingIterations || sandboxTelemetry?.selfHealingSteps || []}
            telemetry={sandboxTelemetry || {}}
            onNavigateToStage={setCurrentTab}
            onRerunPipeline={handleRerunPipeline}
            isRerunning={isRerunning}
          />
        )}

        {currentTab === 'mutation-load' && (
          <View5MutationLoad
            mutants={mutationReport?.mutants || []}
            autocannonMetrics={mutationReport?.autocannonMetrics || []}
            onRerunPipeline={handleRerunPipeline}
            isRerunning={isRerunning}
          />
        )}

        {currentTab === 'diagnostics-fix' && (
          <View6DiagnosticsFix
            originalCode={defectTriage?.originalCode || ''}
            repairedCode={defectTriage?.repairedCode || ''}
            defect={defectTriage}
            defects={defectList}
            actorRole={currentUser?.role || 'developer'}
            repository={selectedRepo}
            prNumber={prScorecard?.prNumber || 1}
            onRepairApplied={loadData}
            onRerunPipeline={handleRerunPipeline}
            isRerunning={isRerunning}
          />
        )}

        {currentTab === 'repositories' && (
          <RepositoriesView
            repositories={repositories}
            selectedRepo={selectedRepo}
            onSelectRepo={handleSelectRepo}
            onCreateRepo={handleCreateRepo}
            onUpdateConfig={handleUpdateConfig}
            onDeleteRepo={handleDeleteRepo}
            onScanRepo={handleScanRepo}
            onSimulatePr={handleSimulatePr}
            onNavigateTab={setCurrentTab}
            openAddModalSignal={openAddRepoNonce}
            onConsumeAddModalSignal={handleConsumeAddRepoSignal}
          />
        )}

        {currentTab === 'profile' && (
          <ProfileAuthView
            currentUser={currentUser}
            onUserChange={setCurrentUser}
            onSignOut={handleSignOut}
          />
        )}
      </main>
    </div>
  );
};

export default App;
