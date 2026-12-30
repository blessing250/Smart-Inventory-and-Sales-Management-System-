# Global notification system

The client root layout hosts `NotificationProvider`, which exposes `useNotifications()` to application components. It renders a responsive stack of dismissible, live-region toasts and a shared confirmation/reason dialog. Notifications support success, error, warning, and information styles with matching icons and dark theme colors.

```tsx
const { notify, confirm } = useNotifications();
notify('success', 'Product saved', 'The server confirmed the update.');
if (await confirm({ title: 'Archive product?', message: 'History will be kept.', confirmLabel: 'Archive product', destructive: true })) {
  // Perform the operation only after the user confirms.
}
```

The shared dialog supports descriptive action labels, destructive styling, Escape cancellation, backdrop cancellation, and keyboard focus on the cancel action. Prompt style workflows should use the shared reason prompt and validate the returned value before submitting. API error messages should continue through the application’s existing response helpers, and notifications should only report success after the request succeeds.

## Migration status

The provider is mounted for the application, and product archive, product cost correction, stock count, and sales return confirmations have been migrated. Other module confirmations and reason prompts still need migration; a codebase search should be used to find remaining native browser dialogs. Existing inline form feedback remains in place pending conversion to field level validation where APIs return structured field errors.

## Accessibility and validation

Toasts announce status and errors to assistive technology and can be dismissed manually; non-error notices expire after five seconds while errors remain until dismissed. The dialog uses alertdialog semantics and labelled text. Lint/build checks and interaction tests should be recorded here after migration is complete. Browser and screen reader behavior still needs manual verification.
