(function () {
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = window.matchMedia("(pointer: fine)").matches;

  var header = document.getElementById("siteHeader");
  var progress = document.querySelector(".scroll-progress");
  var howFill = document.getElementById("howFill");
  var howTrack = document.getElementById("howTrack");
  var howFlag = howTrack && howTrack.querySelector(".how-flag");
  var scrollPending = false;
  function onScroll() {
    var y = window.scrollY || 0;
    if (header) header.classList.toggle("scrolled", y > 40);
    var max = document.documentElement.scrollHeight - window.innerHeight;
    if (progress) progress.style.transform = "scaleX(" + (max > 0 ? y / max : 0) + ")";
    if (howFill && howTrack) {
      // Map directly to the visible rail, not the much taller four-card section.
      // Fill completes while the rail is in the middle of the viewport; the
      // remaining scroll distance lifts Lambda. Scrolling upward reverses both.
      var top = howTrack.getBoundingClientRect().top;
      var travel = Math.max(1, window.innerHeight * 0.42);
      var phase = Math.max(0, Math.min(1, (window.innerHeight * 0.82 - top) / travel));
      var fill = reduced ? 1 : Math.min(1, phase / 0.78);
      var lift = reduced ? 0 : Math.max(0, Math.min(1, (phase - 0.78) / 0.22));
      howFill.style.transform = "scaleX(" + fill + ")";
      if (howFlag) howFlag.style.transform = "translateY(calc(-54% - " + (lift * 20).toFixed(2) + "px))";
    }
  }
  function scheduleScroll() {
    if (scrollPending) return;
    scrollPending = true;
    requestAnimationFrame(function () { scrollPending = false; onScroll(); });
  }
  window.addEventListener("scroll", scheduleScroll, { passive: true });
  window.addEventListener("resize", scheduleScroll, { passive: true });
  onScroll();

  var toggle = document.getElementById("navToggle");
  var nav = document.getElementById("mainNav");
  if (toggle && nav) {
    function setMenuOpen(open) {
      nav.classList.toggle("open", open);
      header.classList.toggle("menu-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    }
    toggle.addEventListener("click", function () {
      setMenuOpen(!nav.classList.contains("open"));
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) setMenuOpen(false);
    });
    document.addEventListener("pointerdown", function (e) {
      if (nav.classList.contains("open") && !header.contains(e.target)) setMenuOpen(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && nav.classList.contains("open")) {
        setMenuOpen(false);
        toggle.focus();
      }
    });
    window.matchMedia("(min-width: 761px)").addEventListener("change", function (e) {
      if (e.matches) setMenuOpen(false);
    });
  }

  function animateCount(el) {
    var target = parseInt(el.getAttribute("data-count"), 10) || 0;
    if (reduced) { el.textContent = target.toLocaleString("en-US"); return; }
    var start = null, dur = 1600;
    function step(ts) {
      if (!start) start = ts;
      var p = Math.min(1, (ts - start) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(target * eased).toLocaleString("en-US");
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-visible");
      entry.target.querySelectorAll("[data-count]").forEach(animateCount);
      if (entry.target.hasAttribute("data-count")) animateCount(entry.target);
      entry.target.querySelectorAll(".stuck-bar").forEach(function (bar) {
        var fill = bar.querySelector("span");
        if (fill) fill.style.transform = "scaleX(" + (Number(bar.getAttribute("data-progress")) / 100) + ")";
      });
      io.unobserve(entry.target);
    });
  }, { threshold: 0.16 });
  document.querySelectorAll(".reveal").forEach(function (el) { io.observe(el); });

  var range = document.getElementById("finishRange");
  var status = document.getElementById("finishStatus");
  var reset = document.getElementById("finishReset");
  var stage = document.getElementById("launchStage");
  var widget = document.getElementById("finishWidget");
  var countdownFrame = null;
  var launchInView = true;
  var launchStartedAt = null;
  var launchElapsed = 0;
  var launchFrom = 0;
  var launchDuration = 10000;
  var countdownRunning = false;
  var smokeTimer = null;
  var previousValue = range ? Number(range.value) : 0;
  var autoCountdownHandled = false;
  var manualCountdownControl = false;
  var replayReady = false;
  function showReplayButton(ready) {
    replayReady = ready;
    if (!reset) return;
    reset.textContent = ready ? "↻ Launch again" : "Reset";
    reset.setAttribute("aria-label", ready ? "Launch the countdown again" : "Reset the countdown");
  }

  // One second per ten slider units; the visual scene renders every frame.
  // Only the text is rounded up to whole T-minus seconds.
  function secondsLeft(v) {
    return Math.max(0, Math.ceil((100 - v) / 10 - 0.000001));
  }
  var processDetail = document.getElementById("finishProcessDetail");
  // Checkpoints start at T-10, -08, -06, -04, -02 and -00.
  // Odd-numbered seconds retain the most recent checkpoint.
  function checkpointFor(v) {
    var seconds = secondsLeft(v);
    if (seconds >= 9) return { title: "Idea", detail: "Scope call with Brian: tell us what your app needs to do." };
    if (seconds >= 7) return { title: "Plan & price", detail: "Agree on scope, price, and milestones before work begins." };
    if (seconds >= 5) return { title: "Design", detail: "Review and approve the look and feel together." };
    if (seconds >= 3) return { title: "Build", detail: "Watch your app take shape through approved milestones." };
    if (seconds >= 1) return { title: "Test together", detail: "Review the app with Brian and work through fixes." };
    return { title: "Liftoff — swing arm clear", detail: "Launch and handoff, with your accounts and code." };
  }
  function labelFor(v) {
    return "T-00:00:" + String(secondsLeft(v)).padStart(2, "0") + " · " + checkpointFor(v).title;
  }
  function stopSmoke() {
    if (smokeTimer !== null) { clearTimeout(smokeTimer); smokeTimer = null; }
    if (stage) {
      stage.classList.remove("smoke-active", "smoke-liftoff");
      stage.style.setProperty("--smoke-intensity", "0");
    }
  }
  function stopCountdown() {
    countdownRunning = false;
    if (countdownFrame !== null) {
      cancelAnimationFrame(countdownFrame);
      countdownFrame = null;
    }
  }
  function setFinish(value) {
    var v = Math.max(0, Math.min(100, value));
    if (range) {
      range.value = String(v);
      range.setAttribute("aria-valuetext", labelFor(v));
    }
    if (range) range.style.setProperty("--countdown-progress", v + "%");
    if (status) {
      var checkpoint = "T−" + String(secondsLeft(v)).padStart(2, "0") + " · " + checkpointFor(v).title.toUpperCase();
      if (status.textContent !== checkpoint) status.textContent = checkpoint;
    }
    if (processDetail) {
      var detail = checkpointFor(v).detail;
      if (processDetail.textContent !== detail) processDetail.textContent = detail;
    }
    if (stage) {
      // Detach gradually over the last two real seconds.
      stage.style.setProperty("--release", Math.max(0, Math.min(1, (v - 80) / 20)).toFixed(4));
      // Accelerate through the final second; by T-00 the A is above
      // the clipped launch window. Scrubbing backwards returns it to the pad.
      // Reduced-motion users see the static rocket without a fly-off.
      var liftoffProgress = Math.max(0, Math.min(1, (v - 90) / 10));
      stage.style.setProperty("--lift", (reduced ? 0 : Math.pow(liftoffProgress, 3)).toFixed(4));
      var caption = stage.querySelector(".launch-caption");
      if (caption) caption.textContent = v >= 100 ? "CLEAR / LIFTOFF" :
        v >= 90 ? "SWING ARM / CLEARING" : "SWING ARM / READY";
      if (!reduced && v >= 30 && v < 100) {
        stage.classList.add("smoke-active");
        stage.classList.remove("smoke-liftoff");
        // Gentle steam at T-7, increasing continuously to the full plume at T-0.
        stage.style.setProperty("--smoke-intensity",
          (0.18 + 0.82 * (v - 30) / 70).toFixed(4));
      } else if (v < 30 || reduced) {
        stage.classList.remove("smoke-active", "smoke-liftoff");
        stage.style.setProperty("--smoke-intensity", "0");
      }
    }
    if (widget) widget.classList.toggle("is-launched", v >= 100);

    previousValue = v;
  }
  function finishLaunch() {
    stopCountdown();
    setFinish(100);
    if (reduced || !stage) return;
    stage.classList.add("smoke-active", "smoke-liftoff");
    stage.style.setProperty("--smoke-intensity", "1");
    if (smokeTimer !== null) clearTimeout(smokeTimer);
    smokeTimer = setTimeout(function () {
      stopSmoke();
    }, 3000);
  }
  function resumeCountdown() {
    if (!countdownRunning || !launchInView || document.hidden || countdownFrame !== null) return;
    launchStartedAt = null;
    function frame(timestamp) {
      countdownFrame = null;
      if (!countdownRunning || !launchInView || document.hidden) return;
      if (launchStartedAt === null) launchStartedAt = timestamp;
      var elapsed = Math.min(launchDuration, launchElapsed + timestamp - launchStartedAt);
      if (elapsed >= launchDuration) { countdownRunning = false; finishLaunch(); return; }
      setFinish(launchFrom + (100 - launchFrom) * elapsed / launchDuration);
      countdownFrame = requestAnimationFrame(frame);
    }
    countdownFrame = requestAnimationFrame(frame);
  }
  function pauseCountdown() {
    if (countdownFrame !== null) {
      cancelAnimationFrame(countdownFrame);
      countdownFrame = null;
    }
    if (countdownRunning && launchStartedAt !== null) {
      launchElapsed += performance.now() - launchStartedAt;
      launchStartedAt = null;
    }
  }
  function startCountdown(fromValue) {
    stopCountdown();
    stopSmoke();
    launchFrom = Math.max(0, Math.min(99.999, fromValue));
    if (reduced) { setFinish(100); return; }
    launchDuration = (100 - launchFrom) * 100;
    launchElapsed = 0;
    launchStartedAt = null;
    countdownRunning = true;
    setFinish(launchFrom);
    resumeCountdown();
  }
  if (range) {
    setFinish(Number(range.value) || 0);
    range.addEventListener("input", function () {
      manualCountdownControl = true;
      showReplayButton(false);
      // Mouse, touch and keyboard interaction can interrupt the moving scene.
      stopCountdown();
      stopSmoke();
      var selected = Number(range.value);
      if (selected >= 100) {
        // A manual scrub to T-00 completes liftoff immediately; Reset or
        // dragging backwards brings the rocket back onto the pad.
        finishLaunch();
      } else setFinish(selected);
    });
  }
  if (reset && range) {
    showReplayButton(false);
    reset.addEventListener("click", function () {
      manualCountdownControl = true;
      if (replayReady) {
        // Secondary action replays the rocket; the orange Launch still goes to contact.
        showReplayButton(false);
        startCountdown(0);
      } else {
        stopCountdown();
        stopSmoke();
        setFinish(0);
        showReplayButton(true);
      }
    });
  }

  // Begin the full client journey only on its first entrance into view.
  // Scrolling remains entirely native; manual controls always win.
  if (widget && range) {
    if (reduced) {
      setFinish(100); // Static final state, without smoke or a timed auto-run.
    } else if ("IntersectionObserver" in window) {
      var launchObserver = new IntersectionObserver(function (entries) {
        if (autoCountdownHandled || manualCountdownControl) {
          launchObserver.disconnect();
          return;
        }
        if (entries.some(function (entry) { return entry.isIntersecting; })) {
          autoCountdownHandled = true;
          launchObserver.disconnect();
          startCountdown(0);
        }
      }, { threshold: 0.2 });
      launchObserver.observe(widget);
    }
  }

  if (widget && !reduced && "IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      launchInView = entries[0].isIntersecting;
      if (launchInView) resumeCountdown();
      else pauseCountdown();
    }, { rootMargin: "80px" }).observe(widget);
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) pauseCountdown();
      else resumeCountdown();
    });
  }

  if (fine && !reduced) {
    document.querySelectorAll(".tilt").forEach(function (card) {
      card.addEventListener("pointermove", function (e) {
        var r = card.getBoundingClientRect();
        var x = (e.clientX - r.left) / r.width - 0.5;
        var y = (e.clientY - r.top) / r.height - 0.5;
        card.style.transform = "perspective(900px) rotateX(" + (-y * 7) + "deg) rotateY(" + (x * 9) + "deg) translateY(-6px)";
      });
      card.addEventListener("pointerleave", function () { card.style.transform = ""; });
    });
    document.querySelectorAll(".magnetic").forEach(function (btn) {
      btn.addEventListener("pointermove", function (e) {
        var r = btn.getBoundingClientRect();
        btn.style.transform = "translate(" + ((e.clientX - r.left - r.width / 2) * 0.14) + "px," + ((e.clientY - r.top - r.height / 2) * 0.22) + "px)";
      });
      btn.addEventListener("pointerleave", function () { btn.style.transform = ""; });
    });
    // Hero phone motion: out-of-phase idle drift, eased cursor parallax
  // with inertia and a gentle return, plus scroll-linked drift. Chips and
  // background blobs move at their own depths. Touch keeps the idle and
  // scroll motion; reduced motion keeps everything still.
  var hero = document.querySelector(".hero");
  var visual = document.querySelector(".hero-visual");
  var frontPhone = document.querySelector(".phone-front");
  var backPhone = document.querySelector(".phone-back");
  var dawnPhone = document.querySelector(".phone-dawn");
  if (hero && visual && frontPhone && backPhone && !reduced) {
    visual.classList.add("motion-live");
    var layers = Array.prototype.slice.call(hero.querySelectorAll("[data-parallax]"));
    var targetX = 0, targetY = 0, curX = 0, curY = 0, curScroll = 0;
    var heroHeight = Math.max(1, hero.offsetHeight);
    var inView = true, running = false;
    window.addEventListener("resize", function () {
      heroHeight = Math.max(1, hero.offsetHeight);
    }, { passive: true });
    if (fine) {
      hero.addEventListener("pointermove", function (event) {
        var rect = hero.getBoundingClientRect();
        targetX = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
        targetY = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
      }, { passive: true });
      hero.addEventListener("pointerleave", function () {
        targetX = 0;
        targetY = 0;
      });
    }
    function frame(now) {
      if (!inView || document.hidden) { running = false; return; }
      curX += (targetX - curX) * 0.065;
      curY += (targetY - curY) * 0.065;
      var scrollTarget = Math.max(0, Math.min(1, (window.scrollY || 0) / heroHeight));
      curScroll += (scrollTarget - curScroll) * 0.08;
      var t = now / 1000;
      var amp = window.innerWidth <= 640 ? 0.55 : window.innerWidth <= 980 ? 0.78 : 1;
      var fx = (Math.sin(t * 0.85) * 11 + curX * 27 + curScroll * 20) * amp;
      var fy = (Math.sin(t * 1.12 + 1.3) * 18 + curY * 19 - curScroll * 60) * amp;
      frontPhone.style.transform =
        "translate3d(" + fx.toFixed(2) + "px," + fy.toFixed(2) + "px,0)" +
        " rotate(" + (4 + Math.sin(t * 0.62) * 1.8 + curX * 2.4 - curScroll * 2).toFixed(2) + "deg)" +
        " rotateY(" + (-11 + curX * 11 + Math.sin(t * 0.74) * 3.4 + curScroll * 7).toFixed(2) + "deg)" +
        " rotateX(" + (3.5 - curY * 7.5 + Math.cos(t * 0.9) * 1.9).toFixed(2) + "deg)";
      var bx = (Math.sin(t * 0.72 + 3.4) * 13 - curX * 19 - curScroll * 17) * amp;
      var by = (Math.sin(t * 0.98 + 4.6) * 21 - curY * 13 - curScroll * 36) * amp;
      backPhone.style.transform =
        "translate3d(" + bx.toFixed(2) + "px," + by.toFixed(2) + "px,0)" +
        " rotate(" + (-6.5 + Math.sin(t * 0.55 + 2.2) * 1.7 - curX * 2 + curScroll * 2.4).toFixed(2) + "deg)" +
        " rotateY(" + (11.5 - curX * 9.5 + Math.sin(t * 0.66 + 1.8) * 3.6 - curScroll * 6).toFixed(2) + "deg)" +
        " rotateX(" + (3 + curY * 6 + Math.cos(t * 0.8 + 2.6) * 1.8).toFixed(2) + "deg)";
      if (dawnPhone) {
        // Third app phone moves on a distinct, subdued phase; it stays
        // within the hero visual rather than drifting toward the copy.
        var dx = (Math.sin(t * 0.81 + 1.8) * 7 + curX * 13 - curScroll * 9) * amp;
        var dy = (Math.sin(t * 0.94 + 2.7) * 13 - curY * 10 - curScroll * 24) * amp;
        dawnPhone.style.transform =
          "translate3d(" + dx.toFixed(2) + "px," + dy.toFixed(2) + "px,0)" +
          " rotate(" + (8 + Math.sin(t * 0.58 + 1.1) * 1.5 + curX * 1.4).toFixed(2) + "deg)" +
          " rotateY(" + (9 - curX * 6).toFixed(2) + "deg)" +
          " rotateX(" + (2 + curY * 4).toFixed(2) + "deg)";
      }
      layers.forEach(function (el) {
        var depth = parseFloat(el.getAttribute("data-parallax")) || 0;
        var lx = curX * depth * amp;
        var ly = (curY * depth * 0.6 - curScroll * depth * 1.15) * amp;
        el.style.translate = lx.toFixed(2) + "px " + ly.toFixed(2) + "px";
      });
      visual.style.setProperty("--mx", curX.toFixed(3));
      visual.style.setProperty("--my", curY.toFixed(3));
      visual.style.setProperty("--sy", curScroll.toFixed(3));
      requestAnimationFrame(frame);
    }
    function start() {
      if (!running) { running = true; requestAnimationFrame(frame); }
    }
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        inView = entries[0].isIntersecting;
        visual.classList.toggle("motion-visible", inView);
        if (inView) start();
      }, { rootMargin: "140px" }).observe(hero);
    }
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && inView) start();
    });
    start();
  }
  // Suspend infinite decorative animations outside their viewport.
  if ("IntersectionObserver" in window) {
    var decorative = document.querySelectorAll(".marquee, .proof-grid, .hero-visual");
    var decorativeObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        entry.target.classList.toggle("motion-visible", entry.isIntersecting);
        entry.target.classList.toggle("motion-offscreen", !entry.isIntersecting);
      });
    }, { rootMargin: "100px" });
    decorative.forEach(function (element) { decorativeObserver.observe(element); });
  }
}})();


/* Accessible project inquiry modal. Every contact/Launch anchor is an entry
   point; never claim a send when the server has no delivery/storage provider. */
(function () {
  var dialog = document.getElementById("contactDialog");
  var form = document.getElementById("contactForm");
  if (!dialog || !form || typeof dialog.showModal !== "function") return;
  var close = document.getElementById("contactDialogClose");
  var cancel = document.getElementById("contactCancel");
  var status = document.getElementById("contactFormStatus");
  var submit = document.getElementById("contactSubmit");
  var fallback = document.getElementById("contactEmailFallback");
  var started = document.getElementById("contactStartedAt");
  var firstField = form.elements.namedItem("name");
  var previousFocus = null;

  function openContact(type) { if (type) { var typeField = form.elements.namedItem("projectType"); if (typeField) typeField.value = type; }
    if (dialog.open) return;
    previousFocus = document.activeElement;
    status.textContent = "";
    status.removeAttribute("data-state");
    fallback.hidden = true;
    started.value = String(Date.now());
    dialog.showModal();
    if (firstField) firstField.focus();
    var nav = document.getElementById("mainNav");
    var toggle = document.getElementById("navToggle");
    if (nav) nav.classList.remove("open");
    var header = document.getElementById("siteHeader");
    if (header) header.classList.remove("menu-open");
    if (toggle) toggle.setAttribute("aria-expanded", "false");
  }
  function closeContact() { if (dialog.open) dialog.close(); }
  document.addEventListener("click", function (event) {
    var el = event.target.closest("a[href='#contact'],[data-contact-open]");
    if (!el) return;
    event.preventDefault();
    openContact(el.getAttribute("data-contact-type"));
  });
  if (close) close.addEventListener("click", closeContact);
  if (cancel) cancel.addEventListener("click", closeContact);
  dialog.addEventListener("click", function (event) {
    if (event.target === dialog) closeContact();
  });
  dialog.addEventListener("close", function () {
    if (previousFocus && previousFocus.isConnected) previousFocus.focus();
  });
  window.addEventListener("hashchange", function () {
    if (window.location.hash === "#contact") openContact();
  });
  // Subpage calls to ../#contact arrive here; open immediately on landing.
  if (window.location.hash === "#contact") openContact();

  function fallbackDraft(info) {
    var subject = "Swing Arm Studios inquiry: " + (info.projectType || "Project");
    var body = "Name: " + info.name + "\nEmail: " + info.email +
      "\nPhone: " + (info.phone || "Not provided") +
      "\nProject: " + info.projectType + "\nStage: " + info.projectStage +
      "\n\n" + info.description.slice(0, 1400);
    fallback.href = "mailto:brian@swingarmstudios.com?subject=" +
      encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
    fallback.hidden = false;
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (!form.reportValidity() || submit.disabled) return;
    var info = Object.fromEntries(new FormData(form).entries());
    status.textContent = "Checking the submission…";
    status.removeAttribute("data-state");
    fallback.hidden = true;
    submit.disabled = true;
    submit.textContent = "Sending…";
    form.setAttribute("aria-busy", "true");
    try {
      var response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify(info)
      });
      var result = await response.json();
      if (!response.ok || !result.ok) {
        throw new Error(result.message || "Online submission could not be completed.");
      }
      status.dataset.state = "success";
      status.textContent = result.mode === "emailed"
        ? "Message accepted for email delivery. Thank you for reaching out."
        : result.mode === "emailed_and_saved"
          ? "Message received and saved, with email accepted for delivery."
          : "Message saved securely. Email delivery is not yet active.";
      form.reset();
      started.value = String(Date.now());
    } catch (error) {
      status.dataset.state = "error";
      status.textContent = (error && error.message ? error.message : "Could not send your message.") +
        " No online confirmation was recorded. You can open an email draft instead.";
      fallbackDraft(info);
    } finally {
      submit.disabled = false;
      submit.textContent = "Send message";
      form.removeAttribute("aria-busy");
    }
  });
})();
