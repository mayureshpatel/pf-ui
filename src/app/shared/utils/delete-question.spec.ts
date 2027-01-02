import { deleteQuestion } from './delete-question';

describe('deleteQuestion', () => {
  it('should build the red dialog with Cancel focused', () => {
    const accept = vi.fn();

    expect(
      deleteQuestion({ title: 'Delete tag?', message: 'Delete the Trip tag?', accept }),
    ).toEqual({
      header: 'Delete tag?',
      message: 'Delete the Trip tag?',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      defaultFocus: 'reject',
      accept,
    });
  });

  it('should use another word for the red button when asked', () => {
    const question = deleteQuestion({
      title: 'Remove budget?',
      message: 'Remove the Food budget?',
      action: 'Remove',
      accept: vi.fn(),
    });

    expect(question.acceptLabel).toBe('Remove');
  });
});
