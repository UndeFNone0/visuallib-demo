import { $ } from './shared.js';

const dialog = $('#accountDialog');
const trigger = $('#openAccount');
const credentials = $('#accountCredentials');
const profileForm = $('#accountProfile');
const passwordForm = $('#accountPassword');
const notice = $('#accountNotice');
const avatars = { book: '📖', moon: '🌙', fox: '🦊', spark: '✦' };
const messages = {
  invalid_username: 'Проверь логин: от 3 до 24 латинских букв, цифр или знаков подчёркивания.',
  invalid_password: 'Пароль должен содержать не менее 12 символов и укладываться в допустимую длину.',
  username_taken: 'Этот логин уже занят.',
  invalid_credentials: 'Проверь логин или пароль.',
  invalid_profile: 'Проверь имя и описание профиля.',
  sign_in_required: 'Срок входа истёк. Войди снова.',
  try_later: 'Сервер занят. Попробуй чуть позже.'
};

let account = null;
let signingUp = false;
let pending = false;

async function request(path, method = 'GET', data) {
  const options = { method, credentials: 'same-origin', cache: 'no-store' };
  if (data !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }
  const response = await fetch('api/account/' + path, options);
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(payload.error), { status: response.status, code: payload.error });
  }
  return payload;
}

function showProfile(profile) {
  $('#accountAvatar').textContent = avatars[profile.avatar] ?? avatars.book;
  $('#accountCard').dataset.accent = profile.accent;
  $('#accountDisplay').textContent = profile.display_name;
  $('#accountBio').textContent = profile.bio;
}

function renderAccount() {
  $('#accountGuest').hidden = Boolean(account);
  $('#accountMember').hidden = !account;
  $('#accountTitle').textContent = account ? 'Мой профиль' : 'Аккаунт';
  trigger.textContent = account ? 'Профиль' : 'Войти';
  if (!account) return;
  $('#accountHandle').textContent = '@' + account.username;
  for (const [key, value] of Object.entries(account.profile)) {
    profileForm.elements.namedItem(key).value = value;
  }
  showProfile(account.profile);
}

function updateMode(register) {
  signingUp = register;
  $('#accountSignIn').setAttribute('aria-pressed', String(!register));
  $('#accountSignUp').setAttribute('aria-pressed', String(register));
  $('#accountRegisterHint').hidden = !register;
  $('#accountSubmit').textContent = register ? 'Создать аккаунт' : 'Войти';
  credentials.elements.password.autocomplete = register ? 'new-password' : 'current-password';
  if (register) credentials.elements.password.minLength = 12;
  else credentials.elements.password.removeAttribute('minlength');
  notice.textContent = '';
}

async function run(button, action) {
  if (pending) return;
  pending = true;
  button.disabled = true;
  notice.textContent = '';
  try {
    await action();
  } catch (error) {
    if (error.code === 'sign_in_required') {
      account = null;
      renderAccount();
    }
    notice.textContent = messages[error.code] ?? 'Не удалось выполнить действие. Попробуй ещё раз.';
  } finally {
    pending = false;
    button.disabled = false;
  }
}

trigger.addEventListener('click', () => {
  renderAccount();
  notice.textContent = '';
  dialog.showModal();
});
dialog.addEventListener('close', () => {
  credentials.elements.password.value = '';
  passwordForm.reset();
});
$('#accountSignIn').addEventListener('click', () => updateMode(false));
$('#accountSignUp').addEventListener('click', () => updateMode(true));
credentials.addEventListener('submit', event => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(credentials));
  run(event.submitter, async () => {
    account = await request(signingUp ? 'register' : 'login', 'POST', values);
    credentials.reset();
    renderAccount();
  });
});
profileForm.addEventListener('input', () => showProfile(Object.fromEntries(new FormData(profileForm))));
profileForm.addEventListener('submit', event => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(profileForm));
  run(event.submitter, async () => {
    account = await request('me', 'PUT', values);
    renderAccount();
    notice.textContent = 'Профиль сохранён.';
  });
});
passwordForm.addEventListener('submit', event => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(passwordForm));
  run(event.submitter, async () => {
    await request('password', 'POST', values);
    passwordForm.reset();
    account = null;
    updateMode(false);
    renderAccount();
    notice.textContent = 'Пароль изменён. Войди с новым паролем.';
  });
});
$('#accountLogout').addEventListener('click', event => {
  run(event.currentTarget, async () => {
    await request('logout', 'POST', {});
    account = null;
    updateMode(false);
    renderAccount();
    notice.textContent = 'Ты вышел из аккаунта.';
  });
});

request('me').then(profile => {
  account = profile;
  renderAccount();
  trigger.hidden = false;
}).catch(error => {
  if (error.code === 'sign_in_required') trigger.hidden = false;
});
