import { Icon } from "./Icon.jsx";

/**
 * Standard CRM search + filter controls bar (`.filter-bar`).
 */
export function FilterBar({ searchValue, onSearch, searchPlaceholder, searchId, children }) {
  return (
    <div class="filter-bar">
      {typeof onSearch === "function" ? (
        <div class="search-wrap">
          <Icon name="search" />
          <input
            type="search"
            id={searchId}
            placeholder={searchPlaceholder}
            value={searchValue}
            onInput={(e) => onSearch(e.target.value)}
          />
        </div>
      ) : null}
      {children}
    </div>
  );
}
