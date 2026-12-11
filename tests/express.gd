extends SceneTree
const Dispatch=preload("res://scripts/dispatch.gd")
var failures := 0

func expect(ok: bool, why: String) -> void:
	if not ok:
		failures+=1
		printerr(why)

func act(turn: Dispatch, action: Array) -> bool:
	match action[0]:
		"m": return turn.move(action[1],action[2])
		"b": return turn.board(action[2],action[1])
		"d": return turn.depart()
	return false

func _initialize() -> void:
	var turn:=Dispatch.new()
	if not turn.has_method("express_limit"):
		printerr("No optional express rules on the playable dispatch model")
		quit(1)
		return
	var certificates:Array=JSON.parse_string(FileAccess.get_file_as_string("res://tests/express-routes.json"))
	var classic:=Dispatch.new()
	classic.configure(1)
	expect(classic.waiting.size()==2,"Ordinary dispatch spawn has not changed")
	expect(turn.configure(1,true) and turn.waiting.size()==3,"Express adds an actual extra connecting passenger")
	var initial:=turn.snapshot()
	for b: Array in [["m",4,0],["d"],["b",0,1],["b",1,4],["b",0,5],["d"]]:
		expect(act(turn,b),"Standard-legal wrong express sequence is playable: %s"%[b])
	var stranded:=turn.snapshot()
	expect(turn.blocked()==0 and turn.connection_late_count()==1 and not turn.depart() and turn.snapshot()==stranded,"A clear four-step walk misses the three-step express connection without mutating state")
	turn.restart()
	expect(turn.snapshot()==initial and turn.express,"Restart restores the originally selected express contract and its additional rider")
	for id in range(certificates.size()):
		turn.configure(id,true)
		var proof:Array=certificates[id]
		expect(turn.express_limit()==proof[0],"Correct authored connection limit")
		var before:=turn.snapshot()
		var first:Array=proof[1][0]
		expect(turn.forecast_connection(first[1],first[2])>=0 and turn.snapshot()==before,"Express prediction isn't a move")
		for action:Array in proof[1]:
			expect(act(turn,action),"Job %d rejects certified express step %s"%[id,action])
		expect(turn.finished and turn.delivered==turn.total_passengers() and turn.remaining()==0,"Every express route carries everyone within budget")
		expect(turn.restore(before) and turn.express and turn.waiting.size()==3,"Rewind restores the selected contract")
	expect(not classic.restore(turn.snapshot()),"An express board cannot overwrite a standard one")
	print("Express dispatch: ", "six certified contracts, capacity, connection rule, pure preview, rewind and restart PASS" if failures==0 else "FAIL")
	quit(1 if failures else 0)
