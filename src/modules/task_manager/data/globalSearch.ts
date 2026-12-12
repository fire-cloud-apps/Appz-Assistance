import type { GlobalSearchModule } from '../../../core/services/globalSearch'
import { TaskRepository } from './repositories/taskRepository'

const repository = new TaskRepository()

export const taskSearchModule: GlobalSearchModule = {
  id: 'task-manager',
  label: 'Task Manager',
  icon: 'lucide:list-todo',
  getItems: async () => (await repository.getTasks()).map(task => ({
    id: `task:${task.id}`,
    title: task.title,
    description: task.description ?? '',
    type: task.parentTaskId ? 'Subtask' : 'Task',
    path: `/task/${task.id}`,
  })),
}
