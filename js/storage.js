// Opslag: alle data staat in localStorage op het apparaat zelf.
// Let op: GitHub Pages heeft geen server, dus accounts en legers zijn per apparaat.

const ACCOUNTS_KEY = "aoscomp_accounts";
const SESSION_KEY = "aoscomp_session";
const LOCAL_ADMIN_PW_KEY = "aoscomp_local_admin_pw";

// Geen wachtwoord in de code (zou in de publieke repo staan). Met backend bepaalt de
// server het admin-wachtwoord; in de lokale modus (zonder backend) staat het per
// apparaat in localStorage en stel je het zelf in via Accountbeheer.
export const SUPERADMIN = { name: "Luc" };

export function getLocalAdminPassword() {
  return localStorage.getItem(LOCAL_ADMIN_PW_KEY) || "";
}
export function setLocalAdminPassword(pw) {
  localStorage.setItem(LOCAL_ADMIN_PW_KEY, pw || "");
}

export function getAccounts() {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNTS_KEY)) || [];
  } catch {
    return [];
  }
}

export function saveAccounts(accounts) {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

export function addAccount(name, password) {
  const accounts = getAccounts();
  if (accounts.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
    throw new Error("Er bestaat al een account met deze naam.");
  }
  accounts.push({ name, password });
  saveAccounts(accounts);
}

export function deleteAccount(name) {
  saveAccounts(getAccounts().filter((a) => a.name !== name));
  localStorage.removeItem(userDataKey(name));
}

export function findAccount(name) {
  if (name.toLowerCase() === SUPERADMIN.name.toLowerCase()) {
    return { ...SUPERADMIN, isAdmin: true };
  }
  return getAccounts().find((a) => a.name.toLowerCase() === name.toLowerCase()) || null;
}

export function setSession(name, isAdmin) {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ name, isAdmin }));
}

export function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    // Oudere versies sloegen alleen de naam op als platte string
    if (!raw.startsWith("{")) return { name: raw, isAdmin: raw.toLowerCase() === SUPERADMIN.name.toLowerCase() };
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

function userDataKey(name) {
  return `aoscomp_data_${name.toLowerCase()}`;
}

export function getUserData(name) {
  try {
    const data = JSON.parse(localStorage.getItem(userDataKey(name)));
    return data || { armies: [], modelLibrary: [] };
  } catch {
    return { armies: [], modelLibrary: [] };
  }
}

export function saveUserData(name, data) {
  localStorage.setItem(userDataKey(name), JSON.stringify(data));
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Een leger opzoeken: je eigen legers of de legers van tegenstanders (`opponentArmies`, zie
// opponents.js) en inspiratielijsten (`inspirationArmies`, inspiration.js). Die gebruiken dezelfde set-up en kijkversie.
export function findArmy(data, id) {
  if (!data || !id) return null;
  for (const key of ["armies", "opponentArmies", "inspirationArmies"]) {
    const a = (data[key] || []).find((x) => x.id === id);
    if (a) return a;
  }
  return null;
}
