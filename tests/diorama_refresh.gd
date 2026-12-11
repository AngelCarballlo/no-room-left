extends SceneTree

var failures:=0
func _initialize() -> void: run.call_deferred()

func run() -> void:
	var buffer:=SubViewport.new()
	buffer.size=Vector2i(390,926)
	root.add_child(buffer)
	var model=load("res://scripts/carriage.gd").new()
	buffer.add_child(model)
	await process_frame
	model.weather(1,true)
	expect(buffer.render_target_update_mode==SubViewport.UPDATE_ONCE,"Docked reduced-motion boards wait for invalidation instead of repeating 3D work")
	model.weather(3,false)
	expect(buffer.render_target_update_mode==SubViewport.UPDATE_ALWAYS,"Active railside weather keeps rendering")
	model.weather(3,true)
	expect(buffer.render_target_update_mode==SubViewport.UPDATE_ONCE,"Disabling weather returns the board to single-frame drawing")
	model.setup([-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1])
	model.weather(1,false)
	model.place(2,4,5,false)
	expect(buffer.render_target_update_mode==SubViewport.UPDATE_ALWAYS,"Actual passenger travel wakes the renderer even on a dry stage")
	await create_timer(.48).timeout
	expect(buffer.render_target_update_mode!=SubViewport.UPDATE_ALWAYS,"The renderer stops repeating the static passenger scene again")
	model.preview_drop(5,1)
	expect(buffer.render_target_update_mode==SubViewport.UPDATE_ONCE,"Selecting a seat invalidates only the displayed frame")
	print("On-demand 3D checks: ", "PASS" if failures==0 else "FAILED")
	quit(0 if failures==0 else 1)

func expect(ok: bool, why: String) -> void:
	if not ok:
		failures+=1
		printerr("FAIL: ",why)
