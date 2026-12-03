/** Barra de abas simples e controlada — usada em modais/formulários com várias seções. */
export function Tabs({
  tabs,
  ativa,
  onChange,
}: {
  tabs: { id: string; label: string; comErro?: boolean }[];
  ativa: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-gray-200 dark:border-gray-800">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
          className={`-mb-px flex-shrink-0 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${
            ativa === tab.id
              ? 'border-brand-600 dark:border-brand-500 text-brand-700 dark:text-brand-200'
              : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
          }`}
        >
          {tab.label}
          {tab.comErro && (
            <span
              className="ml-1.5 inline-block h-2 w-2 rounded-full bg-red-500 align-middle"
              title="Há campos com erro nesta aba"
            />
          )}
        </button>
      ))}
    </div>
  );
}
