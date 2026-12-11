extends SceneTree

const Route = preload("res://scripts/route.gd")
var failures := 0

func _initialize() -> void:
	var r := Route.new()
	expect(r.has_method("start_route"),"Three independently replayable authored lines exist")
	if failures:
		quit(1)
		return
	expect(r.start_route("paseo"),"Paseo is a playable line")
	var intro := r.waiting.duplicate()
	expect(r.start_route("ribera") and r.waiting != intro,"Ribera starts with a different boarding decision")
	expect(r.start_route("cumbre") and r.waiting != intro,"Cumbre starts with another authored schedule")
	expect(not r.start_route("unknown"),"An unknown route does not replace the current one")
	r.start_route("ribera")
	r.stop=2
	r.cells=[-1,-1,-1,2,-1,-1,-1,-1,-1,-1,-1,-1]
	expect(r.allowed_doors()==[5,8],"A Ribera platform closes the left door")
	var state := r.snapshot()
	var paths: Dictionary = r.preview(2)
	expect(paths.has(3) and paths[3]==[3,4,5],"Preview routes a rider toward the right-hand door")
	expect(r.snapshot()==state,"Preview never mutates the line")
	r.cells[4]=5
	r.cells[6]=6
	r.cells[0]=6
	expect(r.has_method("blocking_cells") and r.blocking_cells(2).has(4), "Prediction identifies a rider occupying the path")
	var before_block := r.snapshot()
	expect(r.preview(2)[3].is_empty() and not r.depart() and r.snapshot()==before_block, "A free spot at the closed door is not an exit and departure changes nothing")
	expect(r.move(4,11) and r.moves==1,"A valid shuffle counts as one move")
	var old := {"v":1,"stop":0,"cells":[-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1],"waiting":[2,4,5],"score":0,"delivered":0,"finished":false}
	expect(r.restore(old) and r.line_id=="paseo" and r.moves==0,"Legacy checkpoint restores to the original line")
	expect(r.depart() and r.skipped==3,"Leaving the platform records travelers who couldn't board")
	print("Depth checks: ", "PASS" if failures==0 else "%d FAILED" % failures)
	quit(0 if failures==0 else 1)

func expect(ok: bool, message: String) -> void:
	if not ok:
		printerr("FAIL: ",message)
		failures+=1
