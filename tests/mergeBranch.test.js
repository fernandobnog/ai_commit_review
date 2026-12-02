import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getDeps,
  checkUncommittedChanges,
  promptTargetBranch,
  validateBranches,
  getBranchDivergence,
  syncTargetIntoSource,
  executeBranchMerge,
  promptFollowupAction,
  executeMergeFlow,
} from "../src/mergeBranch.js";

test("mergeBranch.js - Cobertura 100% de Linhas, Branches e Funções (Padrão AAA)", async (t) => {
  await t.test("getDeps deve cobrir ramos com defaults e com injeção customizada", () => {
    // Arrange & Act (Defaults)
    const defaults = getDeps();

    const keys = [
      "getCurrentBranchFn", "listBranchesFn", "switchBranchFn", "pullChangesFn",
      "pushChangesFn", "executeGitCommandFn", "verifyConflictsFn", "updateServerToTestFn", "createCommitFn", "promptFn",
    ];
    keys.forEach((key) => assert.equal(typeof defaults[key], "function"));

    // Arrange & Act (Injected)
    const dummy = () => {};
    const custom = getDeps(Object.fromEntries(keys.map((k) => [k, dummy])));

    // Assert (Injected)
    keys.forEach((key) => assert.equal(custom[key], dummy));
  });

  await t.test("checkUncommittedChanges deve ignorar status limpo, permitir commit ou colocar em stash", async () => {
    let promptCalled = false;
    await checkUncommittedChanges({
      executeGitCommandFn: () => "",
      promptFn: async () => { promptCalled = true; return {}; },
    });
    assert.equal(promptCalled, false);

    let committed = false;
    let callCount = 0;
    await checkUncommittedChanges({
      executeGitCommandFn: () => (++callCount === 1 ? " M file.js" : ""),
      promptFn: async () => ({ shouldCommit: true }),
      createCommitFn: async () => { committed = true; },
    });
    assert.equal(committed, true);

    let stashedCmd = "";
    await checkUncommittedChanges({
      executeGitCommandFn: (cmd) => (cmd.includes("status") ? " M file.js" : (stashedCmd = cmd, "")),
      promptFn: async () => ({ shouldCommit: false }),
    });
    assert.ok(stashedCmd.includes("git stash push"));

    let stashedOnCancel = false;
    await checkUncommittedChanges({
      executeGitCommandFn: (cmd) => {
        if (cmd.includes("status")) return " M file.js";
        if (cmd.includes("git stash")) stashedOnCancel = true;
        return "";
      },
      promptFn: async () => ({ shouldCommit: true }),
      createCommitFn: async () => { throw new Error("Connection error"); },
    });
    assert.equal(stashedOnCancel, true);
  });

  await t.test("promptTargetBranch deve listar branches ou permitir branch customizada", async () => {
    const target1 = await promptTargetBranch("feature/agenda", {
      listBranchesFn: () => ["master", "develop", "feature/agenda"],
      promptFn: async () => ({ target: "develop" }),
    });
    assert.equal(target1, "develop");

    const target2 = await promptTargetBranch("master", {
      listBranchesFn: () => ["master"],
      promptFn: async () => ({ target: "develop" }),
    });
    assert.equal(target2, "develop");

    const target3 = await promptTargetBranch("feature/agenda", {
      listBranchesFn: () => ["master", "feature/agenda"],
      promptFn: async (questions) => {
        const q = questions[0];
        if (q.name === "target") return { target: "__custom__" };
        if (q.name === "customBranch") {
          assert.equal(q.validate(""), "Branch name is required.");
          assert.equal(q.validate("release/v1.0"), true);
          return { customBranch: "release/v1.0" };
        }
        return {};
      },
    });
    assert.equal(target3, "release/v1.0");
  });

  await t.test("validateBranches deve validar ramos, rejeitar caracteres inseguros e impedir merge na mesma branch", () => {
    assert.doesNotThrow(() => validateBranches("feature/agenda", "develop"));
    assert.doesNotThrow(() => validateBranches("feature/agenda", "master"));
    assert.throws(() => validateBranches("", "develop"), /Invalid current branch/);
    assert.throws(() => validateBranches("develop", ""), /Target branch is required/);
    assert.throws(() => validateBranches("develop;rm", "master"), /Invalid or unsafe branch name/);
    assert.throws(() => validateBranches("develop", "develop"), /Cannot merge branch 'develop' into itself/);
  });

  await t.test("getBranchDivergence deve calcular commits behind/ahead e retornar fallback 0 em caso de erro", () => {
    // Arrange: Sucesso
    const successDeps = {
      executeGitCommandFn: (cmd) => {
        if (cmd.includes("git fetch")) return "";
        if (cmd.includes("HEAD..origin/master")) return "3\n";
        if (cmd.includes("origin/master..HEAD")) return "1\n";
        return "";
      },
    };
    const divSuccess = getBranchDivergence("feat/teste", "master", successDeps);
    assert.deepEqual(divSuccess, { behind: 3, ahead: 1 });

    // Arrange: Falha de comando
    const errorDeps = {
      executeGitCommandFn: () => {
        throw new Error("fatal: not a git repo");
      },
    };
    const divError = getBranchDivergence("feat/teste", "master", errorDeps);
    assert.deepEqual(divError, { behind: 0, ahead: 0 });
  });

  await t.test("syncTargetIntoSource deve sincronizar com --no-ff --no-squash --no-edit, commitar conflitos resolvidos ou abortar", async () => {
    // Arrange & Act 1: Sucesso sem conflitos
    const cmds = [];
    let pushed = false;
    await syncTargetIntoSource("feature/agenda", "develop", {
      executeGitCommandFn: (cmd) => { cmds.push(cmd); return ""; },
      pushChangesFn: () => { pushed = true; },
    });
    // Assert 1
    assert.equal(pushed, true);
    assert.deepEqual(cmds, ['git merge --no-ff --no-squash --no-edit -m "Sync develop into feature/agenda" "origin/develop"']);

    // Arrange & Act 2: Conflito resolvido deve finalizar merge commit
    let verifyCalled = false;
    let commitAfterConflict = false;
    await syncTargetIntoSource("feature/agenda", "develop", {
      executeGitCommandFn: (cmd) => {
        if (cmd.includes('git merge --no-ff --no-squash --no-edit -m "Sync develop into feature/agenda" "origin/develop"')) throw new Error("Conflict");
        if (cmd === "git commit --no-edit --no-verify --no-amend") commitAfterConflict = true;
        return "";
      },
      verifyConflictsFn: async () => { verifyCalled = true; },
      pushChangesFn: () => {},
    });
    // Assert 2
    assert.equal(verifyCalled, true);
    assert.equal(commitAfterConflict, true);

    // Arrange & Act 3: Conflito nao resolvido aborta merge
    let abortCalled = false;
    await assert.rejects(
      () => syncTargetIntoSource("feature/agenda", "develop", {
        executeGitCommandFn: (cmd) => {
          if (cmd.includes("git merge --no-ff")) throw new Error("Conflict");
          if (cmd.includes("git merge --abort")) abortCalled = true;
          return "";
        },
        verifyConflictsFn: async () => { throw new Error("Unresolved"); },
        pushChangesFn: () => {},
      }),
      /Unresolved/
    );
    // Assert 3
    assert.equal(abortCalled, true);
  });

  await t.test("executeBranchMerge deve fazer switch, pull, merge --no-ff --no-squash --no-edit e push ou tratar conflitos", async () => {
    // Arrange & Act 1: Sucesso
    const log = [];
    await executeBranchMerge("feature/agenda", "master", {
      switchBranchFn: (b) => log.push(`switch:${b}`),
      pullChangesFn: () => log.push("pull"),
      pushChangesFn: () => log.push("push"),
      executeGitCommandFn: (cmd) => { log.push(cmd); return ""; },
    });
    // Assert 1
    assert.deepEqual(log, [
      "switch:master", "pull",
      'git merge --no-ff --no-squash --no-edit -m "Merge branch \'feature/agenda\' into master" "feature/agenda"',
      "push",
    ]);

    // Arrange & Act 2: Conflito resolvido finaliza merge commit
    let committedResolved = false;
    await executeBranchMerge("feature/agenda", "master", {
      switchBranchFn: () => {},
      pullChangesFn: () => {},
      pushChangesFn: () => {},
      executeGitCommandFn: (cmd) => {
        if (cmd.includes("git merge --no-ff")) throw new Error("Conflict");
        if (cmd === "git commit --no-edit --no-verify --no-amend") committedResolved = true;
        return "";
      },
      verifyConflictsFn: async () => {},
    });
    // Assert 2
    assert.equal(committedResolved, true);

    // Arrange & Act 3: Conflito nao resolvido aborta e volta para origem
    let revertedToSource = false;
    let abortCalled = false;
    await assert.rejects(
      () => executeBranchMerge("feature/agenda", "master", {
        switchBranchFn: (b) => { if (b === "feature/agenda") revertedToSource = true; },
        pullChangesFn: () => {},
        pushChangesFn: () => {},
        executeGitCommandFn: (cmd) => {
          if (cmd.includes("git merge --no-ff")) throw new Error("Conflict");
          if (cmd.includes("git merge --abort")) abortCalled = true;
          return "";
        },
        verifyConflictsFn: async () => { throw new Error("Unresolved"); },
      }),
      /Unresolved/
    );
    // Assert 3
    assert.equal(abortCalled, true);
    assert.equal(revertedToSource, true);
  });

  await t.test("promptFollowupAction deve acionar updateServerToTestFn apenas quando destino for develop e confirmado", async () => {
    let updateCalled = false;
    const depsDevelopYes = {
      promptFn: async () => ({ runUpdateTest: true }),
      updateServerToTestFn: async () => { updateCalled = true; },
    };
    await promptFollowupAction("develop", depsDevelopYes);
    assert.equal(updateCalled, true);

    // Quando runUpdateTest for false, nao deve acionar updateServerToTestFn
    let updateCalledFalse = false;
    await promptFollowupAction("develop", {
      promptFn: async () => ({ runUpdateTest: false }),
      updateServerToTestFn: async () => { updateCalledFalse = true; },
    });
    assert.equal(updateCalledFalse, false);

    // Quando não é develop, não deve perguntar
    let promptCalled = false;
    const depsMaster = {
      promptFn: async () => { promptCalled = true; return {}; },
    };
    await promptFollowupAction("master", depsMaster);
    assert.equal(promptCalled, false);
  });

  await t.test("executeMergeFlow deve orquestrar o fluxo completo com destino interativo ou especificado e divergencia ignorada", async () => {
    const steps = [];
    const deps = {
      executeGitCommandFn: (cmd) => {
        if (cmd.includes("status --porcelain")) return "";
        if (cmd.includes("git fetch")) return "";
        if (cmd.includes("HEAD..origin/master")) return "2\n";
        if (cmd.includes("origin/master..HEAD")) return "1\n";
        steps.push(cmd);
        return "";
      },
      getCurrentBranchFn: () => "feat/nova",
      listBranchesFn: () => ["master", "feat/nova"],
      switchBranchFn: (b) => steps.push(`switch:${b}`),
      pullChangesFn: () => steps.push("pull"),
      pushChangesFn: () => steps.push("push"),
      promptFn: async (questions) => {
        const qName = questions[0].name;
        if (qName === "target") return { target: "master" };
        if (qName === "syncTarget") return { syncTarget: true };
        return {};
      },
    };

    await executeMergeFlow(null, deps);

    assert.ok(steps.includes("pull"));
    assert.ok(steps.some((s) => s.includes('git merge --no-ff --no-squash --no-edit -m "Sync master into feat/nova" "origin/master"')));
    assert.ok(steps.includes("switch:master"));
    assert.ok(steps.some((s) => s.includes("git merge --no-ff --no-squash --no-edit -m \"Merge branch 'feat/nova' into master\"")));
    assert.ok(steps.includes("push"));

    // Act 2: Com specifiedTarget explicito e usuario recusando sync (syncTarget: false)
    const stepsNoSync = [];
    await executeMergeFlow("master", {
      executeGitCommandFn: (cmd) => {
        if (cmd.includes("status --porcelain")) return "";
        if (cmd.includes("git fetch")) return "";
        if (cmd.includes("HEAD..origin/master")) return "1\n";
        if (cmd.includes("origin/master..HEAD")) return "0\n";
        stepsNoSync.push(cmd);
        return "";
      },
      getCurrentBranchFn: () => "feat/nova",
      switchBranchFn: (b) => stepsNoSync.push(`switch:${b}`),
      pullChangesFn: () => stepsNoSync.push("pull"),
      pushChangesFn: () => stepsNoSync.push("push"),
      promptFn: async () => ({ syncTarget: false }),
    });
    assert.ok(!stepsNoSync.some((s) => s.includes("Sync master into")));
    assert.ok(stepsNoSync.includes("push"));

    // Act 3: Sem defasagem (behind = 0)
    const stepsNoBehind = [];
    await executeMergeFlow("master", {
      executeGitCommandFn: (cmd) => {
        if (cmd.includes("status --porcelain")) return "";
        if (cmd.includes("git fetch")) return "";
        if (cmd.includes("rev-list")) return "0\n";
        stepsNoBehind.push(cmd);
        return "";
      },
      getCurrentBranchFn: () => "feat/nova",
      switchBranchFn: (b) => stepsNoBehind.push(`switch:${b}`),
      pullChangesFn: () => stepsNoBehind.push("pull"),
      pushChangesFn: () => stepsNoBehind.push("push"),
    });
    assert.ok(stepsNoBehind.includes("switch:master"));
  });
});
