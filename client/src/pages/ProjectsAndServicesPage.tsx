import { useState } from 'react';
import { Archive, FolderPlus, Link2, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/StatePanels';
import { CriticalityBadge, ServiceStatusBadge } from '../components/common/StatusBadge';
import {
  useArchiveServiceMutation,
  useCreateDependencyMutation,
  useCreateProjectMutation,
  useCreateServiceMutation,
  useDeleteDependencyMutation,
  useDependenciesQuery,
  useProjectsQuery,
  useServicesQuery,
  useUpdateServiceMutation,
} from '../hooks/useSunsetOpsQueries';
import { useWorkspace } from '../hooks/useWorkspace';
import { extractApiErrorMessage } from '../lib/sunsetopsApi';
import type {
  DependencyType,
  ServiceCriticality,
  ServiceRecord,
  ServiceStatus,
} from '../types/api';

export function ProjectsAndServicesPage() {
  const { selectedProject, setSelectedProject, selectedEnvironment, setSelectedEnvironment } =
    useWorkspace();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ServiceStatus | ''>('');
  const [includeArchived, setIncludeArchived] = useState(false);

  // Project creation form state
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [projId, setProjId] = useState('');
  const [projName, setProjName] = useState('');
  const [projEnvs, setProjEnvs] = useState('production, staging');

  // Service create/edit state
  const [editingService, setEditingService] = useState<ServiceRecord | null>(null);
  const [showServiceForm, setShowServiceForm] = useState(false);
  const [svcId, setSvcId] = useState('');
  const [svcName, setSvcName] = useState('');
  const [svcOwner, setSvcOwner] = useState('');
  const [svcVersion, setSvcVersion] = useState('1.0.0');
  const [svcCriticality, setSvcCriticality] = useState<ServiceCriticality>('medium');
  const [svcStatus, setSvcStatus] = useState<ServiceStatus>('active');
  const [svcDesc, setSvcDesc] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Dependency creation state
  const [depSource, setDepSource] = useState('');
  const [depTarget, setDepTarget] = useState('');
  const [depType, setDepType] = useState<DependencyType>('runtime');

  // Confirmation dialogs
  const [archiveTarget, setArchiveTarget] = useState<ServiceRecord | null>(null);
  const [deleteDepTarget, setDeleteDepTarget] = useState<{
    serviceId: string;
    dependencyId: string;
  } | null>(null);

  const { data: projects = [] } = useProjectsQuery();
  const {
    data: services = [],
    isLoading: servicesLoading,
    isError: servicesError,
    error: servicesErrObj,
    refetch: refetchServices,
  } = useServicesQuery({
    ...(selectedProject ? { project: selectedProject } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
    includeArchived,
  });

  const { data: dependencies = [], isLoading: depsLoading } = useDependenciesQuery();

  const createProjectMut = useCreateProjectMutation();
  const createServiceMut = useCreateServiceMutation();
  const updateServiceMut = useUpdateServiceMutation();
  const archiveServiceMut = useArchiveServiceMutation();
  const createDepMut = useCreateDependencyMutation();
  const deleteDepMut = useDeleteDependencyMutation();

  const resetServiceForm = () => {
    setEditingService(null);
    setSvcId('');
    setSvcName('');
    setSvcOwner('');
    setSvcVersion('1.0.0');
    setSvcCriticality('medium');
    setSvcStatus('active');
    setSvcDesc('');
    setFormError(null);
  };

  const openEditService = (svc: ServiceRecord) => {
    setEditingService(svc);
    setSvcId(svc.serviceId);
    setSvcName(svc.name);
    setSvcOwner(svc.owner ?? '');
    setSvcVersion(svc.version ?? '1.0.0');
    setSvcCriticality(svc.criticality ?? 'medium');
    setSvcStatus(svc.status);
    setSvcDesc(svc.description ?? '');
    setFormError(null);
    setShowServiceForm(true);
  };

  const handleProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const envs = projEnvs
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!projId.trim() || !projName.trim() || envs.length === 0) return;

    const created = await createProjectMut.mutateAsync({
      projectId: projId.trim(),
      name: projName.trim(),
      environments: envs,
      defaultEnvironment: envs[0]!,
    });
    setSelectedProject(created.projectId);
    setSelectedEnvironment(created.defaultEnvironment);
    setProjId('');
    setProjName('');
    setShowProjectForm(false);
  };

  const handleServiceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!svcName.trim() || (!editingService && !svcId.trim())) {
      setFormError('Service ID and Name are required.');
      return;
    }

    try {
      if (editingService) {
        await updateServiceMut.mutateAsync({
          serviceId: editingService.serviceId,
          payload: {
            name: svcName.trim(),
            owner: svcOwner.trim() || undefined,
            version: svcVersion.trim() || '1.0.0',
            criticality: svcCriticality,
            status: svcStatus,
            description: svcDesc.trim() || undefined,
          },
        });
      } else {
        await createServiceMut.mutateAsync({
          serviceId: svcId.trim(),
          name: svcName.trim(),
          project: selectedProject || 'default',
          environment: selectedEnvironment || 'production',
          owner: svcOwner.trim() || undefined,
          version: svcVersion.trim() || '1.0.0',
          criticality: svcCriticality,
          status: svcStatus,
          description: svcDesc.trim() || undefined,
        });
      }
      resetServiceForm();
      setShowServiceForm(false);
    } catch (err) {
      setFormError(extractApiErrorMessage(err));
    }
  };

  const handleDependencySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!depSource || !depTarget || depSource === depTarget) return;
    await createDepMut.mutateAsync({
      serviceId: depSource,
      dependencyId: depTarget,
      dependencyType: depType,
    });
    setDepSource('');
    setDepTarget('');
  };

  return (
    <div className="space-y-6">
      <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Projects &amp; Service Registry
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Organize projects, manage service metadata (owners, versions, criticality), and declare
            service dependencies.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowProjectForm((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
          >
            <FolderPlus className="h-4 w-4 text-sunset-500" />
            <span>New Project</span>
          </button>

          <button
            type="button"
            onClick={() => {
              resetServiceForm();
              setShowServiceForm((prev) => !prev);
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-sunset-500/40 bg-sunset-500/20 px-3.5 py-2 text-sm font-medium text-sunset-100 hover:bg-sunset-500/30"
          >
            <Plus className="h-4 w-4 text-sunset-500" />
            <span>Register Service</span>
          </button>
        </div>
      </section>

      {/* Project Creation Panel */}
      {showProjectForm ? (
        <form
          onSubmit={(e) => void handleProjectSubmit(e)}
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-white">Create Project</h2>
          {createProjectMut.isError ? (
            <ErrorBanner message={extractApiErrorMessage(createProjectMut.error)} />
          ) : null}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="proj-id" className="block text-xs font-medium text-slate-300 mb-1">
                Project ID
              </label>
              <input
                id="proj-id"
                type="text"
                required
                placeholder="core-payments"
                value={projId}
                onChange={(e) => setProjId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sunset-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="proj-name" className="block text-xs font-medium text-slate-300 mb-1">
                Project Name
              </label>
              <input
                id="proj-name"
                type="text"
                required
                placeholder="Core Payments"
                value={projName}
                onChange={(e) => setProjName(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sunset-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="proj-envs" className="block text-xs font-medium text-slate-300 mb-1">
                Environments (comma-separated)
              </label>
              <input
                id="proj-envs"
                type="text"
                required
                value={projEnvs}
                onChange={(e) => setProjEnvs(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sunset-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowProjectForm(false)}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createProjectMut.isPending}
              className="rounded-lg bg-sunset-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sunset-500 disabled:opacity-50"
            >
              {createProjectMut.isPending ? 'Creating...' : 'Create Project'}
            </button>
          </div>
        </form>
      ) : null}

      {/* Service Create / Edit Panel */}
      {showServiceForm ? (
        <form
          onSubmit={(e) => void handleServiceSubmit(e)}
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-white">
            {editingService ? `Edit Service: ${editingService.serviceId}` : 'Register New Service'}
          </h2>
          {formError ? <ErrorBanner message={formError} /> : null}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="svc-id" className="block text-xs font-medium text-slate-300 mb-1">
                Service ID
              </label>
              <input
                id="svc-id"
                type="text"
                required
                disabled={Boolean(editingService)}
                placeholder="billing-v1"
                value={svcId}
                onChange={(e) => setSvcId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-50 focus:border-sunset-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="svc-name" className="block text-xs font-medium text-slate-300 mb-1">
                Service Name
              </label>
              <input
                id="svc-name"
                type="text"
                required
                placeholder="Billing Service v1"
                value={svcName}
                onChange={(e) => setSvcName(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sunset-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="svc-owner" className="block text-xs font-medium text-slate-300 mb-1">
                Owner / Team
              </label>
              <input
                id="svc-owner"
                type="text"
                placeholder="platform-core"
                value={svcOwner}
                onChange={(e) => setSvcOwner(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sunset-500 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="svc-version"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Version
              </label>
              <input
                id="svc-version"
                type="text"
                value={svcVersion}
                onChange={(e) => setSvcVersion(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sunset-500 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="svc-criticality"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Criticality
              </label>
              <select
                id="svc-criticality"
                value={svcCriticality}
                onChange={(e) => setSvcCriticality(e.target.value as ServiceCriticality)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sunset-500 focus:outline-none"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <div>
              <label htmlFor="svc-status" className="block text-xs font-medium text-slate-300 mb-1">
                Lifecycle Status
              </label>
              <select
                id="svc-status"
                value={svcStatus}
                onChange={(e) => setSvcStatus(e.target.value as ServiceStatus)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sunset-500 focus:outline-none"
              >
                <option value="active">Active</option>
                <option value="deprecated">Deprecated</option>
                <option value="review">Review</option>
                <option value="retired">Retired</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="svc-desc" className="block text-xs font-medium text-slate-300 mb-1">
              Description
            </label>
            <input
              id="svc-desc"
              type="text"
              placeholder="Optional description of service responsibilities"
              value={svcDesc}
              onChange={(e) => setSvcDesc(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sunset-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                resetServiceForm();
                setShowServiceForm(false);
              }}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createServiceMut.isPending || updateServiceMut.isPending}
              className="rounded-lg bg-sunset-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sunset-500 disabled:opacity-50"
            >
              {editingService ? 'Save Changes' : 'Register Service'}
            </button>
          </div>
        </form>
      ) : null}

      {/* Project quick pills */}
      {projects.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400">Projects:</span>
          <button
            type="button"
            onClick={() => setSelectedProject('')}
            className={`rounded-full border px-3 py-1 ${
              selectedProject === ''
                ? 'border-sunset-500/40 bg-sunset-500/15 text-sunset-100'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            All
          </button>
          {projects.map((p) => (
            <button
              key={p.projectId}
              type="button"
              onClick={() => setSelectedProject(p.projectId)}
              className={`rounded-full border px-3 py-1 ${
                selectedProject === p.projectId
                  ? 'border-sunset-500/40 bg-sunset-500/15 text-sunset-100'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {p.name}
            </button>
          ))}
        </div>
      ) : null}

      {/* Searchable Service Registry */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <label htmlFor="service-search" className="sr-only">
              Search services
            </label>
            <input
              id="service-search"
              type="text"
              placeholder="Search by ID, name, or owner..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-9 pr-3 py-2 text-sm text-white focus:border-sunset-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="service-status-filter" className="sr-only">
              Filter by status
            </label>
            <select
              id="service-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as ServiceStatus | '')}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-sunset-500 focus:outline-none"
            >
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="deprecated">Deprecated</option>
              <option value="review">Review</option>
              <option value="retired">Retired</option>
              <option value="archived">Archived</option>
            </select>

            <label className="inline-flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
                className="rounded border-slate-600 bg-slate-950"
              />
              <span>Show Archived</span>
            </label>
          </div>
        </div>

        {servicesLoading ? <LoadingState label="Loading services..." /> : null}
        {servicesError ? (
          <ErrorBanner
            message={extractApiErrorMessage(servicesErrObj)}
            onRetry={() => void refetchServices()}
          />
        ) : null}

        {!servicesLoading && !servicesError && services.length === 0 ? (
          <EmptyState
            title="No services match the current filter"
            description="Register a service above or load the sample project from the Overview dashboard."
          />
        ) : null}

        {!servicesLoading && services.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <tr>
                  <th className="py-2.5 pr-4">Service</th>
                  <th className="py-2.5 pr-4">Owner</th>
                  <th className="py-2.5 pr-4">Version</th>
                  <th className="py-2.5 pr-4">Criticality</th>
                  <th className="py-2.5 pr-4">Env</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {services.map((svc) => (
                  <tr key={svc.serviceId} className="hover:bg-slate-800/30">
                    <td className="py-3 pr-4">
                      <div className="font-medium text-white">{svc.name}</div>
                      <div className="font-mono text-xs text-slate-400">{svc.serviceId}</div>
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-300">
                      {svc.owner || 'Unassigned'}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-slate-300">
                      v{svc.version || '1.0.0'}
                    </td>
                    <td className="py-3 pr-4">
                      <CriticalityBadge criticality={svc.criticality ?? 'medium'} />
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-slate-300">
                      {svc.environment}
                    </td>
                    <td className="py-3 pr-4">
                      <ServiceStatusBadge status={svc.status} />
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditService(svc)}
                          className="rounded-md border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                          aria-label={`Edit ${svc.serviceId}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {svc.status !== 'archived' ? (
                          <button
                            type="button"
                            onClick={() => setArchiveTarget(svc)}
                            className="rounded-md border border-rose-500/30 bg-rose-950/40 p-1.5 text-rose-300 hover:bg-rose-900/50"
                            aria-label={`Archive ${svc.serviceId}`}
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      {/* Dependency Management */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Link2 className="h-4 w-4 text-sunset-500" />
          <h2 className="text-sm font-semibold text-white">Declared Service Dependencies</h2>
        </div>
        <p className="text-xs text-slate-400">
          Edge <span className="font-mono text-slate-200">Consumer &rarr; Dependency</span> means
          the consumer relies on the target dependency.
        </p>

        <form
          onSubmit={(e) => void handleDependencySubmit(e)}
          className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
        >
          <div>
            <label htmlFor="dep-source" className="block text-xs text-slate-400 mb-1">
              Consumer Service (A)
            </label>
            <select
              id="dep-source"
              value={depSource}
              onChange={(e) => setDepSource(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="">Select consumer...</option>
              {services.map((s) => (
                <option key={s.serviceId} value={s.serviceId}>
                  {s.serviceId}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="dep-target" className="block text-xs text-slate-400 mb-1">
              Depends On (B)
            </label>
            <select
              id="dep-target"
              value={depTarget}
              onChange={(e) => setDepTarget(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="">Select dependency...</option>
              {services.map((s) => (
                <option key={s.serviceId} value={s.serviceId}>
                  {s.serviceId}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="dep-type" className="block text-xs text-slate-400 mb-1">
              Type
            </label>
            <select
              id="dep-type"
              value={depType}
              onChange={(e) => setDepType(e.target.value as DependencyType)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="runtime">runtime</option>
              <option value="data">data</option>
              <option value="messaging">messaging</option>
              <option value="build">build</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={!depSource || !depTarget || depSource === depTarget || createDepMut.isPending}
            className="rounded-lg bg-slate-800 border border-slate-600 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
          >
            Add Dependency
          </button>
        </form>

        {createDepMut.isError ? (
          <ErrorBanner message={extractApiErrorMessage(createDepMut.error)} />
        ) : null}

        {depsLoading ? (
          <LoadingState label="Loading declared dependencies..." />
        ) : dependencies.length === 0 ? (
          <p className="text-xs text-slate-400">No declared dependency edges yet.</p>
        ) : (
          <div className="divide-y divide-slate-800 rounded-lg border border-slate-800 bg-slate-950/60">
            {dependencies.map((dep) => (
              <div
                key={`${dep.serviceId}->${dep.dependencyId}`}
                className="flex items-center justify-between px-4 py-2.5 text-sm"
              >
                <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                  <span className="text-white">{dep.serviceId}</span>
                  <span className="text-slate-500">&rarr;</span>
                  <span className="text-sunset-300">{dep.dependencyId}</span>
                  <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-300">
                    {dep.dependencyType}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setDeleteDepTarget({
                      serviceId: dep.serviceId,
                      dependencyId: dep.dependencyId,
                    })
                  }
                  className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-rose-300"
                  aria-label={`Remove dependency ${dep.serviceId} to ${dep.dependencyId}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title="Archive Service"
        description={
          archiveTarget
            ? `Archive "${archiveTarget.name}" (${archiveTarget.serviceId})? Archived services are hidden from active inventories while preserving historical assessments.`
            : ''
        }
        confirmLabel="Archive Service"
        isBusy={archiveServiceMut.isPending}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={async () => {
          if (!archiveTarget) return;
          await archiveServiceMut.mutateAsync(archiveTarget.serviceId);
          setArchiveTarget(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteDepTarget)}
        title="Remove Dependency Edge"
        description={
          deleteDepTarget
            ? `Remove declared dependency "${deleteDepTarget.serviceId} -> ${deleteDepTarget.dependencyId}"?`
            : ''
        }
        confirmLabel="Remove Dependency"
        isBusy={deleteDepMut.isPending}
        onCancel={() => setDeleteDepTarget(null)}
        onConfirm={async () => {
          if (!deleteDepTarget) return;
          await deleteDepMut.mutateAsync(deleteDepTarget);
          setDeleteDepTarget(null);
        }}
      />
    </div>
  );
}
