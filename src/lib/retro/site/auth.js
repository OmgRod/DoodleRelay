// Retro auth pages: login, register, forgot/reset password and MFA challenge (ES5).
export const AUTH = `
  function safeReturnTo() {
    var raw = readQuery("returnTo");
    if (!raw || raw.charAt(0) !== "/" || (raw.length > 1 && raw.charAt(1) === "/")) return "/retro";
    return raw;
  }

  function finishSignIn() {
    window.location.href = safeReturnTo();
  }

  function renderLogin() {
    var view = el("view");
    view.innerHTML = '<h1>Sign in</h1>'
      + '<div id="loginBox" class="card">'
      + '<div class="label">Email</div>'
      + '<input id="loginEmail" class="field" type="text" value="" />'
      + '<div class="label">Password</div>'
      + '<input id="loginPassword" class="field" type="password" value="" />'
      + '<button id="loginBtn" class="btn go full">Sign in</button>'
      + '<p class="small"><a href="/retro/forgot-password">Forgot password?</a> \\u00b7 <a href="/retro/register">Create an account</a></p>'
      + '</div>'
      + '<div id="qrBox" class="card"><div class="label">Sign in with a phone</div><div id="qrContent"><p class="small muted">Loading QR code...</p></div></div>'
      + '<div id="mfaBox"></div>';
    bindId("loginBtn", "click", function () { submitLogin(); });
    bindId("loginPassword", "keypress", function (ev) {
      if ((ev.keyCode || ev.which) === 13) { if (ev.preventDefault) ev.preventDefault(); submitLogin(); }
    });
    startQrLogin();
  }

  var QR_LOGIN = { id: "", polls: 0 };

  function startQrLogin() {
    QR_LOGIN.id = "";
    QR_LOGIN.polls = 0;
    var content = el("qrContent");
    if (!content) return;
    content.innerHTML = '<p class="small muted">Loading QR code...</p>';
    authPost("qr-login/start", {}, function (status, data) {
      if (!el("qrContent")) return;
      if (status !== 200 || !data || !data.id) {
        content.innerHTML = '<p class="small muted">QR sign-in is not available now. Use email and password.</p>';
        return;
      }
      QR_LOGIN.id = data.id;
      QR_LOGIN.polls = 0;
      content.innerHTML = '<p class="small">Scan this with your phone camera, then approve the sign-in. Sign in on the phone first if you need to.</p>'
        + '<img id="qrImage" src="' + esc(data.image) + '" width="220" height="220" alt="Login QR code" style="display:block;margin:0 auto 6px auto;border:1px solid #2C2249" />'
        + '<div id="qrStatus" class="small muted">Waiting for approval...</div>';
      pollQrLogin();
    });
  }

  function pollQrLogin() {
    if (!QR_LOGIN.id) return;
    if (!el("qrStatus")) { QR_LOGIN.id = ""; return; }
    var pollId = QR_LOGIN.id;
    authGet("qr-login/" + encodeURIComponent(pollId), function (status, data) {
      if (!el("qrStatus") || QR_LOGIN.id !== pollId) return;
      if (status === 200 && data && data.status === "approved" && data.access_token) {
        QR_LOGIN.id = "";
        setMsg("");
        finishSignIn();
        return;
      }
      if (status === 200 && data && data.status === "pending") {
        QR_LOGIN.polls += 1;
        if (QR_LOGIN.polls > 100) { showQrExpired(); return; }
        window.setTimeout(pollQrLogin, 2000);
        return;
      }
      showQrExpired();
    });
  }

  function showQrExpired() {
    QR_LOGIN.id = "";
    var box = el("qrStatus");
    if (box) box.innerHTML = 'QR code expired. <a href="/retro/login">Reload to get a new code</a>.';
  }

  function submitLogin() {
    var email = trimStr(el("loginEmail") ? el("loginEmail").value : "").toLowerCase();
    var password = el("loginPassword") ? el("loginPassword").value : "";
    if (!email || !password) { setMsg("Enter your email and password.", "err"); return; }
    setMsg("Signing in...");
    authPost("login", { email: email, password: password }, function (status, data) {
      if (status === 200 && data && data.access_token) {
        setMsg("");
        finishSignIn();
        return;
      }
      if (status === 200 && data && data.mfa_required) {
        setMsg("");
        showMfaForLogin(data.challenge_token, data.mfa_methods || []);
        return;
      }
      setMsg((data && data.error) || "Could not sign in.", "err");
    });
  }

  var MFA_STATE = { token: "", methods: [], emailToken: "" };

  function showMfaForLogin(challengeToken, methods) {
    MFA_STATE.token = challengeToken;
    MFA_STATE.methods = methods || [];
    MFA_STATE.emailToken = "";
    renderMfaBox();
  }

  function renderMfaBox() {
    var box = el("mfaBox");
    if (!box) return;
    var methods = MFA_STATE.methods;
    var html = '<div class="card"><div class="label">Two-factor verification</div>';
    if (methods.indexOf("totp") >= 0) {
      html += '<div style="margin-bottom:8px"><div class="label">Code from your authenticator app</div>'
        + '<input id="mfaTotp" class="field" type="text" maxlength="6" value="" />'
        + '<button id="mfaTotpBtn" class="btn sm go">Verify code</button></div>';
    }
    if (methods.indexOf("email") >= 0) {
      html += '<div style="margin-bottom:8px"><div class="label">Code sent to your email</div>'
        + '<button id="mfaEmailSend" class="btn sm">Send email code</button>';
      if (MFA_STATE.emailToken) {
        html += '<input id="mfaEmailCode" class="field" type="text" maxlength="6" value="" />'
          + '<button id="mfaEmailBtn" class="btn sm go">Verify email code</button>';
      }
      html += '</div>';
    }
    if (methods.indexOf("passkey") >= 0) {
      html += '<p class="small muted">Passkeys need a modern browser. Use another method here, or sign in with a passkey on the main site.</p>';
    }
    if (!methods.length) html += '<p class="muted">No verification method is available.</p>';
    html += '</div>';
    box.innerHTML = html;
    bindId("mfaTotpBtn", "click", function () {
      var code = trimStr(el("mfaTotp") ? el("mfaTotp").value : "");
      verifyMfa("totp", code, "");
    });
    bindId("mfaEmailSend", "click", function () {
      setMsg("Sending email code...");
      authPost("mfa/email/send", { challenge_token: MFA_STATE.token }, function (status, data) {
        if (status === 200 && data && data.token) {
          MFA_STATE.emailToken = data.token;
          setMsg("Code sent to your email.", "ok");
          renderMfaBox();
        } else {
          setMsg((data && data.error) || "Could not send the email code.", "err");
        }
      });
    });
    bindId("mfaEmailBtn", "click", function () {
      var code = trimStr(el("mfaEmailCode") ? el("mfaEmailCode").value : "");
      verifyMfa("email", code, MFA_STATE.emailToken);
    });
  }

  function verifyMfa(method, code, codeToken) {
    if (!code) { setMsg("Enter the code.", "err"); return; }
    var payload = { challenge_token: MFA_STATE.token, method: method, code: code };
    if (method === "email") payload.code_token = codeToken;
    setMsg("Checking code...");
    authPost("mfa/verify", payload, function (status, data) {
      if (status === 200 && data && data.access_token) {
        setMsg("");
        finishSignIn();
        return;
      }
      setMsg((data && data.error) || "That code did not work.", "err");
    });
  }

  function renderRegister() {
    var ref = readQuery("ref");
    el("view").innerHTML = '<h1>Create an account</h1>'
      + '<div id="registerBox" class="card">'
      + '<div class="label">Email</div>'
      + '<input id="regEmail" class="field" type="text" value="" />'
      + '<div class="label">Password (8+ characters)</div>'
      + '<input id="regPassword" class="field" type="password" value="" />'
      + '<div class="label">Invite code (optional)</div>'
      + '<input id="regRef" class="field" type="text" value="' + esc(ref) + '" />'
      + '<button id="regBtn" class="btn go full">Create account</button>'
      + '<p class="small"><a href="/retro/login">Already have an account? Sign in</a></p>'
      + '</div>'
      + '<div id="verifyBox"></div>'
      + '<div id="mfaBox"></div>';
    bindId("regBtn", "click", function () { submitRegister(); });
  }

  var REG_EMAIL = "";

  function submitRegister() {
    var email = trimStr(el("regEmail") ? el("regEmail").value : "").toLowerCase();
    var password = el("regPassword") ? el("regPassword").value : "";
    var ref = trimStr(el("regRef") ? el("regRef").value : "");
    if (!email || !password) { setMsg("Enter an email and password.", "err"); return; }
    setMsg("Creating account...");
    authPost("register", { email: email, password: password, ref: ref }, function (status, data) {
      if (status === 200 && data && data.ok) {
        REG_EMAIL = email;
        setMsg("");
        renderVerifyBox();
      } else {
        setMsg((data && data.error) || "Could not create the account.", "err");
      }
    });
  }

  function renderVerifyBox() {
    var box = el("verifyBox");
    if (!box) return;
    box.innerHTML = '<div class="card"><div class="label">Check your email</div>'
      + '<p class="small">Enter the 6-digit code sent to ' + esc(REG_EMAIL) + '.</p>'
      + '<input id="otpInput" class="field" type="text" maxlength="6" value="" />'
      + '<button id="otpBtn" class="btn go">Verify email</button>'
      + '<button id="otpResend" class="mini">Resend code</button></div>';
    bindId("otpBtn", "click", function () {
      var code = trimStr(el("otpInput") ? el("otpInput").value : "");
      if (!/^\\d{6}$/.test(code)) { setMsg("Enter the 6-digit code.", "err"); return; }
      setMsg("Verifying...");
      authPost("verify-otp", { email: REG_EMAIL, otpCode: code }, function (status, data) {
        if (status === 200 && data && data.access_token) {
          setMsg("");
          finishSignIn();
          return;
        }
        if (status === 200 && data && data.mfa_required) {
          setMsg("");
          showMfaForLogin(data.challenge_token, data.mfa_methods || []);
          return;
        }
        setMsg((data && data.error) || "That code did not work.", "err");
      });
    });
    bindId("otpResend", "click", function () {
      authPost("resend-otp", { email: REG_EMAIL }, function (status, data) {
        if (status === 200) setMsg("A new code was sent.", "ok");
        else setMsg((data && data.error) || "Could not resend the code.", "err");
      });
    });
  }

  function renderForgot() {
    el("view").innerHTML = '<h1>Forgot password</h1>'
      + '<div class="card">'
      + '<p class="small muted">Enter your email and we will send a reset link.</p>'
      + '<input id="forgotEmail" class="field" type="text" value="" />'
      + '<button id="forgotBtn" class="btn go full">Send reset link</button>'
      + '<p class="small"><a href="/retro/login">Back to sign in</a></p>'
      + '</div>';
    bindId("forgotBtn", "click", function () {
      var email = trimStr(el("forgotEmail") ? el("forgotEmail").value : "").toLowerCase();
      if (!email) { setMsg("Enter your email.", "err"); return; }
      setMsg("Sending...");
      authPost("reset-password-request", { email: email }, function (status, data) {
        if (status === 200) setMsg("If that email has an account, a reset link is on its way.", "ok");
        else setMsg((data && data.error) || "Could not send the reset email.", "err");
      });
    });
  }

  function renderReset() {
    var token = readQuery("token");
    el("view").innerHTML = '<h1>Reset password</h1>'
      + '<div class="card">'
      + (token
        ? '<div class="label">New password (8+ characters)</div>'
          + '<input id="resetPassword" class="field" type="password" value="" />'
          + '<button id="resetBtn" class="btn go full">Set new password</button>'
        : '<p class="muted">This reset link is missing a token. Request a new one.</p>')
      + '<p class="small"><a href="/retro/forgot-password">Request a new link</a> \\u00b7 <a href="/retro/login">Sign in</a></p>'
      + '</div>';
    bindId("resetBtn", "click", function () {
      var pass = el("resetPassword") ? el("resetPassword").value : "";
      if (!pass || pass.length < 8) { setMsg("Password must be at least 8 characters.", "err"); return; }
      setMsg("Saving...");
      authPost("reset-password", { resetToken: token, newPassword: pass }, function (status, data) {
        if (status === 200) setMsg("Password updated. You can sign in now.", "ok");
        else setMsg((data && data.error) || "Could not reset the password.", "err");
      });
    });
  }

  function renderMfaPage() {
    loadMe(function (me) {
      if (me) {
        window.location.href = "/retro/account?tab=mfa";
        return;
      }
      var token = readQuery("token");
      if (!token) {
        el("view").innerHTML = '<div class="card"><p>Sign in first to manage two-factor authentication.</p>'
          + '<a class="btn go" href="/retro/login">Sign in</a></div>';
        return;
      }
      authGet("mfa-challenge?token=" + encodeURIComponent(token), function (status, data) {
        if (status === 200 && data && data.mfa_required) {
          el("view").innerHTML = '<h1>Two-factor verification</h1><div id="mfaBox"></div>';
          showMfaForLogin(data.challenge_token || token, data.mfa_methods || []);
        } else {
          el("view").innerHTML = '<div class="card"><p>That sign-in expired. Try again.</p>'
            + '<a class="btn go" href="/retro/login">Sign in</a></div>';
        }
      });
    });
  }
`;
