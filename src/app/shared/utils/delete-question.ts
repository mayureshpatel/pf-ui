import { Confirmation } from 'primeng/api';

export interface DeleteQuestion {
  title: string;
  message: string;
  action?: string;
  accept: () => void;
}

export function deleteQuestion({
  title,
  message,
  action = 'Delete',
  accept,
}: DeleteQuestion): Confirmation {
  return {
    header: title,
    message,
    icon: 'pi pi-exclamation-triangle',
    acceptLabel: action,
    rejectLabel: 'Cancel',
    acceptButtonStyleClass: 'p-button-danger',
    defaultFocus: 'reject',
    accept,
  };
}
