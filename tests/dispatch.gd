extends SceneTree
var failures := 0

func expect(ok: bool, why: String) -> void:
	if not ok:
		failures+=1
		printerr(why)

func _initialize() -> void:
	if not ResourceLoader.exists("res://scripts/dispatch.gd"):
		printerr("No playable two-stop dispatch mode in shipped resources.")
		quit(1)
		return
	var model=load("res://scripts/dispatch.gd")
	var solutions:Array=JSON.parse_string(FileAccess.get_file_as_string("res://tests/dispatch-routes.json"))
	var d=model.new()
	expect(solutions.size()==d.JOBS.size() and solutions.size()>=6,"Every dispatch needs an authored deterministic solution")
	for id in range(solutions.size()):
		expect(d.configure(id),"Must load dispatch %d" % id)
		var initial:Dictionary=d.snapshot()
		expect(d.phase()=="unload" and not d.board(d.cells.find(-1)),"Unload before allowing boarders")
		expect(not d.depart() and d.snapshot()==initial,"Blocked dispatch does not mutate")
		var first:Array=solutions[id][0]
		var preview:Vector2i=d.forecast(first[1],first[2])
		expect(preview.x>=0 and d.snapshot()==initial,"Forecast reports consequences without committing")
		expect(d.move(first[1],first[2]) and d.remaining()==d.job()[3]-1 and d.restore(initial) and d.snapshot()==initial,"Undo restores the used moving ticket")
		for action:Array in solutions[id]:
			var ok:bool=d.move(action[1],action[2]) if action[0]=="m" else (d.board(action[2],action[1]) if action[0]=="b" else d.depart())
			expect(ok,"Dispatch %d rejects certified step %s" % [id,action])
			if d.phase()=="load":
				var queue_state:Dictionary=d.snapshot()
				expect(not d.depart() and d.snapshot()==queue_state,"Dispatch cannot abandon passengers")
		expect(d.finished and d.remaining()==0 and d.delivered==d.total_passengers(),"Every certified dispatch finishes on exactly its planned budget")
		expect(not d.depart() and not d.move(1,2),"Completed dispatch cannot mutate scores")
	d.configure(0)
	expect(d.forecast(6,1)==Vector2i(0,1) and d.forecast(3,7)==Vector2i(0,0),"Opening the doors now is not enough; spending the only ticket badly leaves a rider trapped in Muelle")
	expect(d.move(3,7) and not d.move(2,0),"No additional relocation beyond the ticket limit")
	if failures==0:
		print("Despacho: 6 certified routes, staged loading, no abandoned riders, pure forecast, move budget and undo PASS")
	quit(1 if failures else 0)
