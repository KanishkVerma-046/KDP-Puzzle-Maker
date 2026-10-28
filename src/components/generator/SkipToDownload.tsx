export interface SkipToDownloadProps {
  /** The generator's id base, as passed to GeneratorActions. */
  id: string;
}

export const downloadButtonId = (id: string) => `${id}-download`;
export const actionsId = (id: string) => `${id}-actions`;

/**
 * "Skip to download": the first stop in a generator's settings panel, hidden until it has
 * focus (it then sits over the panel's top corner, so nothing moves). It moves focus past
 * the settings to Download PDF, or to the actions when the button is disabled.
 */
export function SkipToDownload({ id }: SkipToDownloadProps) {
  return (
    <a
      href={`#${downloadButtonId(id)}`}
      class="skip-link pointer-events-none absolute top-3 left-3 z-10 rounded-sm bg-primary px-3 py-2 text-button-md text-on-primary opacity-0 focus:pointer-events-auto focus:opacity-100 focus-visible:focus-ring"
      onClick={(event) => {
        const button = document.getElementById(downloadButtonId(id));
        if (!(button instanceof HTMLButtonElement)) return;
        event.preventDefault();
        if (button.disabled) document.getElementById(actionsId(id))?.focus();
        else button.focus();
      }}
    >
      Skip to download
    </a>
  );
}

export default SkipToDownload;
