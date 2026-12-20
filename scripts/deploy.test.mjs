import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

// Exercise the real deploy shell against a stateful Docker double. No real Docker or service calls.
async function attempt(scenario){
 const dir=await mkdtemp(join(tmpdir(),'arena-deploy-test-'));
 const sha='a'.repeat(40),database='postgresql://test-only@127.0.0.1/not_real',invite='artificial-invite-only-for-smoke';
 const trace=join(dir,'trace'),state=join(dir,'state');
 const mocks={
  gh:`printf '%s\n' "$*" >> "$TRACE"
      out="\${!#}"; mkdir "$out/empty"
      tar czf "$out/arena-$FIXTURE_SHA.tar.gz" -C "$out/empty" .
      printf '{"source":"%s"}\n' "$FIXTURE_SHA" > "$out/version.json"
      (cd "$out"; sha256sum ./*.tar.gz version.json > SHA256SUMS)`,
  docker:`
      source "$STATE"
      save(){ declare -p live prior candidate live_name attempt restored | sed 's/^declare -- //' > "$STATE"; }
      printf '%s\n' "$*" >> "$TRACE"
      which_id(){ case "$1" in
        live-id) test "$live" != missing && echo live-id;;
        gherkin-arena) if [[ "$live_name" == "$1" && "$live" != missing ]]; then echo live-id; elif [[ "$candidate" == running ]]; then echo candidate-id; else return 1; fi;;
        gherkin-arena-previous) if [[ "$live_name" == "$1" && "$live" != missing ]]; then echo live-id; elif [[ "$prior" == stopped ]]; then echo prior-id; else return 1; fi;;
        *) return 1;;
      esac; }
      case "$1" in
        container)
          id=$(which_id "\${!#}") || exit 1
          if [[ "$3" == '-f' ]]; then
            case "$4" in
              '{{.Id}}') echo "$id";;
              '{{.Name}}') echo "/$live_name";;
              '{{.State.Running}}') if [[ "$live" == running ]]; then echo true; else echo false; fi;;
              *arena.deploy*) if [[ "$id" == candidate-id ]]; then echo "$attempt"; else echo '<no value>'; fi;;
              *) exit 99;;
            esac
          fi;;
        inspect) echo 19080;;
        build) :;;
        run)
          while (( $# )); do case "$1" in
            --name) if [[ "$2" == gherkin-arena ]]; then candidate=running; fi; shift;;
            --label) attempt="\${2#*=}"; shift;;
          esac; shift; done
          save;;
        rm)
          case "\${!#}" in
            gherkin-arena-previous) [[ "$SCENARIO" != prior-remove-failed ]] || exit 8; prior=missing;;
            gherkin-arena) candidate=missing;;
          esac; save;;
        stop)
          [[ "$live" == running ]] || exit 9; live=stopped; save
          [[ "$SCENARIO" != stop-reported-failure ]];;
        rename)
          id=$(which_id "$2") || exit 10; [[ "$id" == live-id ]] || exit 11
          if [[ "$3" == gherkin-arena-previous && "$SCENARIO" == rename-failed ]]; then exit 12; fi
          live_name="$3"; save
          if [[ "$3" == gherkin-arena-previous && "$SCENARIO" == interrupted ]]; then kill -TERM "$PPID"; fi;;
        start) [[ "$(which_id "$2")" == live-id ]] || exit 13; live=running; restored=1; save;;
        *) exit 98;;
      esac`,
  curl:`base="\${!#}"; printf 'curl %s\n' "$base" >> "$TRACE"; source "$STATE"
      if [[ "$base" == *:8080/* ]]; then
       if [[ "$candidate" == running ]]; then [[ "$SCENARIO" != live-failed && "$SCENARIO" != restored-incompatible ]] || exit 22
       else [[ "$live" == running && "$live_name" == gherkin-arena ]] || exit 22; fi
      fi
      case "$base" in
        */version.json) printf '{"source":"%s"}' "$FIXTURE_SHA";;
        */api/v1/account/access)
          if [[ "$base" == *:8080/* && "$candidate" != running ]] &&
             [[ "$SCENARIO" == previous-public || ( "$SCENARIO" == restored-incompatible && "$restored" == 1 ) ]]; then
            printf '{"enabled":false,"requireAccount":false,"requireInvite":false}'
          else printf '{"enabled":true,"requireAccount":true,"requireInvite":true}'; fi;;
        */readyz)
          if [[ "$SCENARIO" == probe-failed && "$base" == *:19080/* ]]; then exit 22; fi
          printf '{"ok":true,"protocol":1}';;
        *) exit 25;;
      esac`,
  sleep:':',
 };
 try {
  await writeFile(trace,'');
  await writeFile(state,`live=${scenario==='first'?'missing':'running'}\nprior=stopped\ncandidate=missing\nlive_name=gherkin-arena\nattempt=\nrestored=0\n`);
  await Promise.all(Object.entries(mocks).map(([name,body])=>writeFile(join(dir,name),`#!/bin/bash\nset -eu\n${body}\n`,{mode:0o700})));
  const env={...process.env,PATH:`${dir}:${process.env.PATH}`,TRACE:trace,STATE:state,SCENARIO:scenario,FIXTURE_SHA:sha,
   ARENA_PORT:'8080',DATABASE_URL:scenario==='missing'?'':database,PUBLIC_ORIGIN:'https://arena.example.invalid',ARENA_PREVIEW_INVITE:invite,ACCOUNT_TRUST_PROXY_HOPS:'1'};
  const result=spawnSync('bash',['scripts/deploy.sh',sha],{env,encoding:'utf8',timeout:15000});
  assert.ifError(result.error);
  const commands=await readFile(trace,'utf8');
  for(const secret of [database,invite])for(const output of [commands,result.stdout,result.stderr])assert.ok(!output.includes(secret),'Secret value escaped into a command or log');
  return {status:result.status,commands,state:await readFile(state,'utf8')};
 } finally {await rm(dir,{recursive:true,force:true})}
}
const running=result=>assert.match(result.state,/^live="?running"?$/m);

test('missing protected configuration prevents fetching or starting anything',async()=>{
 const result=await attempt('missing');assert.equal(result.status,1);assert.equal(result.commands,'');
});
test('unready probes leave the live process untouched; healthy probes precede a swap',async()=>{
 const red=await attempt('probe-failed');assert.notEqual(red.status,0);assert.doesNotMatch(red.commands,/stop -t/);running(red);
 const green=await attempt('healthy');assert.equal(green.status,0);assert.match(green.commands,/--env DATABASE_URL --env PUBLIC_ORIGIN --env ARENA_PREVIEW_INVITE/);
 assert.ok(green.commands.indexOf('19080/readyz')<green.commands.indexOf('stop -t'));
 assert.match(green.commands,/19080\/api\/v1\/account\/access/);assert.match(green.state,/live_name="?gherkin-arena-previous"?/);
 const first=await attempt('first');assert.equal(first.status,0);assert.doesNotMatch(first.commands,/stop -t/);
});
test('failure to clear the previous slot aborts before stopping the healthy live service',async()=>{
 const result=await attempt('prior-remove-failed');assert.notEqual(result.status,0);assert.doesNotMatch(result.commands,/stop -t/);running(result);
});
test('failed stop or rename and TERM after rename restore the original live identity',async()=>{
 for(const scenario of ['stop-reported-failure','rename-failed','interrupted']){
  const result=await attempt(scenario);assert.notEqual(result.status,0,scenario);running(result);
  assert.match(result.state,/^live_name="?gherkin-arena"?$/m,scenario);assert.match(result.commands,/start live-id/,scenario);
 }
});
test('failed live readiness restores the previous container without a deployment success',async()=>{
 const result=await attempt('live-failed');assert.notEqual(result.status,0);running(result);
 assert.match(result.commands,/rename live-id gherkin-arena\n.*\nstart live-id/);
 assert.match(result.state,/^candidate="?missing"?$/m);
});
test('public previous revisions cannot be adopted or left running after rollback',async()=>{
 const current=await attempt('previous-public');assert.notEqual(current.status,0);assert.doesNotMatch(current.commands,/stop -t|start live-id/);running(current);
 const corrupt=await attempt('restored-incompatible');assert.notEqual(corrupt.status,0);assert.match(corrupt.commands,/start live-id/);
 assert.match(corrupt.state,/^live="?stopped"?$/m);
 const afterStart=corrupt.commands.split('start live-id')[1];
 assert.equal((afterStart.match(/8080\/api\/v1\/account\/access/g)??[]).length,1,'Stops immediately on an explicit public policy');
});
