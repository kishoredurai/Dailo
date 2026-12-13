import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { NewProjectButton } from "@/components/projects/new-project-button";
import { ProjectsManager } from "@/components/projects/projects-manager";
import { Skeleton } from "@/components/ui/skeleton";
import { startOfIsoWeek, todayKey } from "@/lib/dates";
import { listProjectsWithStats } from "@/lib/queries/projects";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Projects" };

async function ProjectList() {
  const user = await requireUser();
  const projects = await listProjectsWithStats(user.id, startOfIsoWeek(todayKey(user.timezone)));
  return (
    <div className="animate-enter [--stagger:1]">
      <ProjectsManager projects={projects} />
    </div>
  );
}

function ProjectListSkeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 3 }, (_, i) => (
        <Skeleton key={i} className="h-40 rounded-xl" />
      ))}
    </div>
  );
}

export default function ProjectsPage() {
  return (
    <>
      <PageHeader title="Projects" description="Clients and initiatives you log work against.">
        <NewProjectButton />
      </PageHeader>
      <Suspense fallback={<ProjectListSkeleton />}>
        <ProjectList />
      </Suspense>
    </>
  );
}
