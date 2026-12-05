import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TaskEditForm } from "@/components/crm/task-edit-form";
import { Eyebrow } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page";
import { PageSuspense } from "@/components/ui/page-suspense";
import { getCurrentUser } from "@/lib/auth";
import { listClientOptions, listPropertyOptions, type Option } from "@/lib/db/activity";
import { utcToZonedLocal } from "@/lib/i18n/timezone";
import { getTask } from "@/lib/tasks/data";
import { taskId } from "@/lib/tasks/validation";
import { deleteTaskAndReturnAction, updateTaskAction } from "../../actions";

export const metadata: Metadata = { title: "Feladat szerkesztése" };

/** The task's own link stays selectable even if it is archived (pickers list active ones only). */
function withCurrent(options: Option[], current: { id: string; name: string } | null): Option[] {
  return current && !options.some((o) => o.id === current.id) ? [...options, { id: current.id, name: current.name }] : [...options];
}

async function EditTaskContent({ params, searchParams }: PageProps<"/tasks/[id]/edit">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!taskId.safeParse(id).success) notFound();
  const user = await getCurrentUser();
  const task = await getTask(user, id);
  if (!task) notFound();
  const [clients, properties] = await Promise.all([
    listClientOptions(user, { include: task.client?.id }),
    listPropertyOptions(user, { include: task.property?.id }),
  ]);
  const back = typeof query.back === "string" && /^\/(?![/\\])/.test(query.back) ? query.back : "/tasks";

  return (
    <div className="flex flex-col gap-8">
      <PageHeader eyebrow={<Eyebrow>Feladatok</Eyebrow>} title="Feladat szerkesztése" />
      <TaskEditForm
        action={updateTaskAction.bind(null, task.id, back)}
        deleteAction={deleteTaskAndReturnAction.bind(null, task.id, back)}
        initialValues={{
          title: task.title,
          description: task.description ?? "",
          due_at: utcToZonedLocal(task.dueAt, user.timezone),
          priority: task.priority,
          client_id: task.client?.id ?? "",
          property_id: task.property?.id ?? "",
        }}
        clients={withCurrent(clients, task.client)}
        properties={withCurrent(properties, task.property)}
        cancelHref={back}
        fromDeal={task.dealMilestone != null}
      />
    </div>
  );
}

export default function EditTaskPage(props: PageProps<"/tasks/[id]/edit">) {
  return (
    <PageSuspense>
      <EditTaskContent {...props} />
    </PageSuspense>
  );
}
